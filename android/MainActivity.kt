package dev.streamdroid.pad

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.view.*
import android.webkit.*
import java.io.*
import java.net.InetSocketAddress
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.*
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.*
import org.json.JSONObject

private const val ORIGIN = "https://pad.streamdroid.invalid/"
private const val PORT = 48156
private fun digest(data: ByteArray) = MessageDigest.getInstance("SHA-256").digest(data)
    .joinToString("") { "%02x".format(it) }

// The initial TLS connection sends no credential. The user must compare a code
// derived from the leaf certificate and a fresh nonce before approving on the PC.
private class Trust(private val pin: String) : X509TrustManager {
    override fun getAcceptedIssuers() = emptyArray<X509Certificate>()
    override fun checkClientTrusted(chain: Array<X509Certificate>, auth: String) { throw CertificateException() }
    override fun checkServerTrusted(chain: Array<X509Certificate>, auth: String) {
        val cert = chain.firstOrNull() ?: throw CertificateException()
        cert.checkValidity()
        if (pin.isNotEmpty() && digest(cert.encoded) != pin) throw CertificateException("PC identity changed")
    }
}

class MainActivity : Activity() {
    private lateinit var view: WebView
    private val prefs by lazy { getSharedPreferences("pc", MODE_PRIVATE) }
    private val epoch = AtomicInteger()
    private val write = Executors.newSingleThreadScheduledExecutor()
    @Volatile private var socket: SSLSocket? = null
    @Volatile private var ready = false
    private var loaded = false
    private var active = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        view = WebView(this)
        view.setBackgroundColor(0xff10121a.toInt())
        view.settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            blockNetworkLoads = true
            setSupportMultipleWindows(false)
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest) = true
            override fun shouldInterceptRequest(v: WebView, request: WebResourceRequest): WebResourceResponse {
                val file = request.url.toString().removePrefix(ORIGIN)
                val mime = when(file) {
                    "icons.js","deck.js","phone.js" -> "text/javascript"
                    "deck.css" -> "text/css"
                    "phone.html" -> "text/html"
                    else -> return WebResourceResponse("text/plain","UTF-8",null)
                }
                return WebResourceResponse(mime, "UTF-8", assets.open(file))
            }
            override fun onPageFinished(v: WebView, url: String) {
                loaded = true
                if (active) resumeLink()
            }
        }
        view.addJavascriptInterface(Bridge(),"Phone")
        setContentView(view)
        view.loadUrl(ORIGIN+"phone.html")
        write.scheduleWithFixedDelay({
            val s = socket
            if (ready && s != null) send(s,"{\"type\":\"ping\"}")
        }, 6, 6, TimeUnit.SECONDS)
    }
    override fun onStart(){ super.onStart();active=true;if(loaded)resumeLink() }
    override fun onStop(){ active=false;stopLink();super.onStop() }
    override fun onDestroy(){ write.shutdownNow();view.destroy();super.onDestroy() }
    @Suppress("DEPRECATION")
    override fun onWindowFocusChanged(hasFocus:Boolean){
        super.onWindowFocusChanged(hasFocus)
        if(hasFocus)window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_FULLSCREEN or
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
    }
    override fun onBackPressed() {
        if (loaded) view.evaluateJavascript("backToSettings()", null) else finish()
    }
    private fun stopLink(){
        epoch.incrementAndGet()
        ready=false
        val s=socket
        socket=null
        if(s!=null) Thread { runCatching{s.close()} }.start()
    }
    private fun resumeLink(){
        val ip=prefs.getString("ip","").orEmpty()
        if(ip.isEmpty())message("setup") else connect(ip,false)
    }
    private fun emit(v:JSONObject, gen:Int=epoch.get()) {
        runOnUiThread {
            if(!active||gen!=epoch.get())return@runOnUiThread
            view.evaluateJavascript("receive("+JSONObject.quote(v.toString())+")",null)
        }
    }
    private fun message(kind:String,info:String="",gen:Int=epoch.get()) {
        emit(JSONObject().put("type",kind).put("info",info).put("ip",prefs.getString("ip","")),gen)
    }
    inner class Bridge {
        @JavascriptInterface fun pair(ip:String){
            if(ip.split('.').size!=4||ip.split('.').any { !it.matches(Regex("[0-9]{1,3}")) || it.toInt() !in 0..255 }){
                message("setup","PC의 IPv4 주소를 확인하세요.");return
            }
            runOnUiThread { connect(ip,true) }
        }
        @JavascriptInterface fun screen(width:Int,height:Int){
            val s=socket ?: return
            write.execute {
                if(s===socket && ready)send(s,JSONObject().put("type","screen").put("width",width).put("height",height).toString())
            }
        }
        @JavascriptInterface fun cancel(){runOnUiThread{stopLink()}}
        @JavascriptInterface fun clear(){
            runOnUiThread{stopLink();prefs.edit().clear().apply();message("setup")}
        }
        @JavascriptInterface fun exit(){runOnUiThread{finish()}}
        @JavascriptInterface fun press(id:String,key:String,rev:Int){
            val s=socket ?: return
            if(!ready)return
            val time=System.nanoTime()
            val payload=JSONObject().put("type","press").put("id",id).put("key",key).put("rev",rev).toString()
            write.execute {
                if(s===socket && ready && System.nanoTime()-time<500_000_000)send(s,payload)
            }
            runOnUiThread { view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY) }
        }
    }
    private fun send(s:SSLSocket,line:String) {
        try {s.outputStream.write((line+"\n").toByteArray());s.outputStream.flush()}
        catch(_:IOException){runCatching{s.close()}}
    }
    private fun connect(ip:String,pair:Boolean){
        stopLink()
        val gen=epoch.get()
        Thread {
            var initial=pair
            while(gen==epoch.get()){
                message("connecting",ip,gen)
                try {
                    val pin=if(initial)"" else prefs.getString("pin","").orEmpty()
                    if(!initial && pin.isEmpty())return@Thread
                    val ssl=SSLContext.getInstance("TLS")
                    ssl.init(null,arrayOf(Trust(pin)),null)
                    val s=ssl.socketFactory.createSocket() as SSLSocket
                    s.use {
                        if(gen!=epoch.get())return@Thread
                        socket=s
                        s.soTimeout=12000
                        s.tcpNoDelay=true
                        s.connect(InetSocketAddress(ip,PORT),4500)
                        s.startHandshake()
                        val leaf=digest(s.session.peerCertificates[0].encoded)
                        if(initial)send(s,"{\"type\":\"pair\"}")
                        else send(s,JSONObject().put("type","login").put("token",prefs.getString("token","")).toString())
                        val input=BufferedReader(InputStreamReader(s.inputStream,Charsets.UTF_8),32768)
                        var compared=false
                        while(gen==epoch.get()){
                            val msg=readMessage(input)
                            if(gen!=epoch.get())return@Thread
                            when(val type=msg.getString("type")){
                                "compare" -> {
                                    check(initial && !compared)
                                    val code=digest((leaf+":"+msg.getString("nonce")).toByteArray()).take(8).uppercase()
                                    message("compare",code,gen);compared=true;s.soTimeout=130000
                                }
                                "paired" -> {
                                    check(initial && compared)
                                    val token=msg.getString("token")
                                    check(token.matches(Regex("[0-9a-f]{64}")))
                                    prefs.edit().putString("ip",ip).putString("pin",leaf).putString("token",token).apply()
                                    initial=false;s.soTimeout=12000
                                }
                                "denied","revoked" -> {
                                    if(type=="revoked")prefs.edit().clear().apply()
                                    message("setup",if(type=="revoked")"PC에서 연결을 해제했습니다." else "PC에서 ‘휴대폰 연결’을 누르고 다시 시도하세요.",gen)
                                    return@Thread
                                }
                                "deck","stats","ack" -> {
                                    check(!initial)
                                    if(type=="deck")ready=true
                                    emit(msg,gen)
                                }
                            }
                        }
                    }
                }catch(e:Exception){
                    if(gen!=epoch.get())return@Thread
                    if(initial||e is SSLHandshakeException){
                        message("setup",if(e is SSLHandshakeException)"PC 인증서를 확인할 수 없습니다. 다시 연결하세요." else "PC 주소와 네트워크, 연결 대기 상태를 확인하세요.",gen)
                        return@Thread
                    }
                }finally{if(gen==epoch.get()){ready=false;socket=null}}
                Thread.sleep(1800)
            }
        }.start()
    }
    private fun readMessage(input:BufferedReader):JSONObject {
        val text=StringBuilder()
        val block=CharArray(8192)
        while(text.length<5_500_000){
            input.mark(block.size)
            val count=input.read(block)
            if(count<0)throw EOFException()
            for(i in 0 until count) {
                if(block[i]=='\n'){
                    text.append(block,0,i)
                    if(i+1<count){input.reset();input.skip((i+1).toLong())}
                    return JSONObject(text.toString())
                }
            }
            text.append(block,0,count)
        }
        throw IOException("message too large")
    }
}
