use std::fs;
use std::path::Path;

fn copy_dir_recursive(src: &Path, dst: &Path) {
    if !src.exists() {
        return;
    }
    let _ = fs::create_dir_all(dst);
    let Ok(entries) = fs::read_dir(src) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let target = dst.join(entry.file_name());
        if path.is_dir() {
            copy_dir_recursive(&path, &target);
        } else {
            let _ = fs::copy(&path, &target);
        }
    }
}

fn stage_desktop_frontend() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let root = manifest_dir.parent().unwrap_or(manifest_dir);
    let dist = root.join("dist-desktop");

    if dist.exists() {
        let _ = fs::remove_dir_all(&dist);
    }
    let _ = fs::create_dir_all(&dist);

    copy_dir_recursive(&root.join("ui"), &dist.join("ui"));
    copy_dir_recursive(&root.join("desktop"), &dist.join("desktop"));

    let desktop_index = root.join("desktop").join("index.html");
    if desktop_index.exists() {
        let _ = fs::copy(&desktop_index, dist.join("index.html"));
    }

    for asset in ["aurora-logo.png", "aurora-logo.ico"] {
        let src = root.join(asset);
        if src.exists() {
            let _ = fs::copy(&src, dist.join(asset));
        }
    }

    let icons_dir = manifest_dir.join("icons");
    let _ = fs::create_dir_all(&icons_dir);
    if root.join("aurora-logo.ico").exists() {
        let _ = fs::copy(root.join("aurora-logo.ico"), icons_dir.join("icon.ico"));
    }
    if root.join("aurora-logo.png").exists() {
        let _ = fs::copy(root.join("aurora-logo.png"), icons_dir.join("icon.png"));
    }
    if root.join("aurora-logo.icns").exists() {
        let _ = fs::copy(root.join("aurora-logo.icns"), icons_dir.join("icon.icns"));
    }

    println!("cargo:rerun-if-changed=../ui");
    println!("cargo:rerun-if-changed=../desktop");
    println!("cargo:rerun-if-changed=../aurora-logo.png");
    println!("cargo:rerun-if-changed=../aurora-logo.ico");
}

fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/platform/notifications.m");
        println!("cargo:rerun-if-changed=src/platform/foreground.m");
        println!("cargo:rustc-link-lib=framework=AppKit");
        cc::Build::new()
            .file("src/platform/foreground.m")
            .file("src/platform/notifications.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("aurora_notifications");
        println!("cargo:rustc-link-lib=framework=Foundation");
        println!("cargo:rustc-link-lib=framework=UserNotifications");
    }
    stage_desktop_frontend();
    tauri_build::build();
}
