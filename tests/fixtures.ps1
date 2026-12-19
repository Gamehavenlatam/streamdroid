param([Parameter(Mandatory)][string]$OutputDir,[string]$FFmpeg='ffmpeg')
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
function New-StreamDroidFixture([string]$Name,[string]$Source,[string[]]$Flags){
    & $FFmpeg -n -hide_banner -loglevel error -f lavfi -i $Source @Flags (Join-Path $OutputDir "demo.$Name")
    if($LASTEXITCODE -ne 0){throw "Could not generate $Name"}
}
New-StreamDroidFixture png 'smptebars=s=320x180' @('-frames:v','1')
New-StreamDroidFixture mp4 'testsrc2=s=320x180:r=8:duration=2' @('-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart')
New-StreamDroidFixture gif 'color=red:s=320x180:d=2:r=8' @('-vf',"drawbox=x=0:y=0:w=iw:h=ih:color=yellow:t=fill:enable='lt(mod(t,1),0.5)'",'-loop','0')
New-StreamDroidFixture webp 'color=green:s=320x180:d=2:r=8' @('-vf',"drawbox=x=0:y=0:w=iw:h=ih:color=blue:t=fill:enable='lt(mod(t,1),0.5)'",'-c:v','libwebp_anim','-loop','0')
New-StreamDroidFixture webm 'color=purple:s=320x180:d=2:r=8' @('-vf',"drawbox=x=0:y=0:w=iw:h=ih:color=cyan:t=fill:enable='lt(mod(t,1),0.5)'",'-c:v','libvpx-vp9')
