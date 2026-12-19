use std::{env, fs, path::PathBuf, process::Command};
// Small four-key app mark, stored as a 32-bit DIB with an alpha channel.
fn icon() -> Vec<u8> {
    let mut data = vec![0, 0, 1, 0, 1, 0, 32, 32, 0, 0, 1, 0, 32, 0];
    for n in [
        40u32 + 32 * 32 * 4 + 128,
        22,
        40,
        32,
        64,
        0x200001,
        0,
        4096,
        0,
        0,
        0,
        0,
    ] {
        data.extend(n.to_le_bytes());
    }
    for y in (0i32..32).rev() {
        for x in 0i32..32 {
            let dx = x.min(31 - x);
            let dy = y.min(31 - y);
            let px = if (7 - dx).max(0).pow(2) + (7 - dy).max(0).pow(2) > 53 {
                [0, 0, 0, 0]
            } else if (6..15).contains(&dx) && (6..15).contains(&dy) {
                if (x < 16) == (y < 16) {
                    [255, 255, 255, 255]
                } else {
                    [255, 205, 213, 255]
                }
            } else {
                [237, 100, 118, 255]
            };
            data.extend(px);
        }
    }
    data.extend([0; 128]);
    data
}
fn main() {
    println!("cargo:rerun-if-changed=../web");
    println!("cargo:rerun-if-changed=default.json");
    println!("cargo:rerun-if-changed=build.rs");
    let dir = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    fs::write(dir.join("logo.ico"), icon()).unwrap();
    fs::write(dir.join("app.rc"), "1 ICON \"logo.ico\"").unwrap();
    let sdk = PathBuf::from(env::var_os("ProgramFiles(x86)").unwrap_or_default())
        .join("Windows Kits/10/bin");
    let rc = sdk
        .read_dir()
        .ok()
        .into_iter()
        .flatten()
        .flatten()
        .map(|v| v.path().join("x64/rc.exe"))
        .filter(|p| p.is_file())
        .max()
        .unwrap_or_else(|| "rc.exe".into());
    if Command::new(rc)
        .args(["/nologo", "app.rc"])
        .current_dir(&dir)
        .status()
        .is_ok_and(|s| s.success())
    {
        println!("cargo:rustc-link-arg={}", dir.join("app.res").display());
    }
}
