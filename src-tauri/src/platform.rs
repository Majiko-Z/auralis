use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsInfo {
    pub product: String,
    pub display_version: String,
    pub build: u32,
    pub architecture: String,
    pub supported: bool,
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CapabilityGate {
    pub id: String,
    pub label: String,
    pub available: bool,
    pub minimum: String,
    pub current: String,
    pub reason: String,
    pub alternative: Option<String>,
}

pub fn os_info() -> OsInfo {
    let build = os_build_number();
    let product = if build >= 22000 {
        "Windows 11".to_string()
    } else if build > 0 {
        "Windows 10".to_string()
    } else {
        "Windows".to_string()
    };
    let display_version = marketing_version(build);
    let label = if build > 0 {
        if display_version.starts_with("Build ") {
            format!("{product} {display_version}")
        } else {
            format!("{product} {display_version}（Build {build}）")
        }
    } else {
        format!("{product}（版本未知）")
    };
    OsInfo {
        supported: build >= 19045,
        product,
        display_version,
        build,
        architecture: std::env::consts::ARCH.to_string(),
        label,
    }
}

pub fn capabilities(os: &OsInfo) -> Vec<CapabilityGate> {
    let app_capture_available = os.build >= 22621;
    let device_usage_available = os.build >= 19045;
    let current = os.label.clone();

    vec![
        CapabilityGate {
            id: "per-application-capture".to_string(),
            label: "应用级音频采集".to_string(),
            available: app_capture_available,
            minimum: "Windows 11 22H2（Build 22621）".to_string(),
            current: current.clone(),
            reason: if app_capture_available {
                "当前系统支持按进程树采集音频".to_string()
            } else {
                "此功能至少需要 Windows 11 22H2（Build 22621）".to_string()
            },
            alternative: if app_capture_available {
                None
            } else {
                Some("系统声音采集".to_string())
            },
        },
        CapabilityGate {
            id: "device-usage".to_string(),
            label: "扬声器 / 麦克风占用检测".to_string(),
            available: device_usage_available,
            minimum: "Windows 10 22H2（Build 19045）".to_string(),
            current: current.clone(),
            reason: if device_usage_available {
                "当前系统支持 Core Audio 会话元数据检测".to_string()
            } else {
                "当前系统低于 Windows 10 22H2".to_string()
            },
            alternative: Some("Windows 声音设置".to_string()),
        },
    ]
}

#[cfg(windows)]
fn os_build_number() -> u32 {
    windows_version::OsVersion::current().build
}

#[cfg(not(windows))]
fn os_build_number() -> u32 {
    0
}

fn marketing_version(build: u32) -> String {
    match build {
        19041 => "2004".to_string(),
        19042 => "20H2".to_string(),
        19043 => "21H1".to_string(),
        19044 => "21H2".to_string(),
        19045 => "22H2".to_string(),
        22000 => "21H2".to_string(),
        22621 => "22H2".to_string(),
        22631 => "23H2".to_string(),
        26100 => "24H2".to_string(),
        26200 => "25H2".to_string(),
        n if n > 0 => format!("Build {n}"),
        _ => "版本未知".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn labels_windows_10_and_11() {
        assert_eq!(marketing_version(19045), "22H2");
        assert_eq!(marketing_version(22621), "22H2");
        assert_eq!(marketing_version(26200), "25H2");
    }

    #[test]
    fn app_capture_gate_is_build_sensitive() {
        let win10 = OsInfo {
            product: "Windows 10".into(),
            display_version: "22H2".into(),
            build: 19045,
            architecture: "x86_64".into(),
            supported: true,
            label: "Windows 10 22H2（Build 19045）".into(),
        };
        let win11 = OsInfo {
            build: 22621,
            ..win10.clone()
        };
        let gates10 = capabilities(&win10);
        let gates11 = capabilities(&win11);
        assert!(!gates10[0].available);
        assert!(gates11[0].available);
        assert!(gates10[1].available);
        assert_eq!(gates10[0].current, "Windows 10 22H2（Build 19045）");
        assert_eq!(gates10[0].current.matches("Build 19045").count(), 1);
        assert_eq!(gates11[0].current, "Windows 10 22H2（Build 19045）");
    }

    #[test]
    fn unknown_build_marketing_label_is_not_duplicated() {
        assert_eq!(marketing_version(99999), "Build 99999");
    }
}
