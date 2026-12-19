use crate::{actions::Action, http::invalid};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, io};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(deny_unknown_fields)]
pub struct Deck {
    pub pages: Vec<Page>,
    pub bg: String,
    pub gap: i32,
    pub radius: i32,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(deny_unknown_fields)]
pub struct Page {
    pub id: String,
    pub name: String,
    pub items: Vec<Item>,
    #[serde(default)]
    pub app: String,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(deny_unknown_fields)]
pub struct Item {
    pub id: String,
    pub kind: String,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    pub label: String,
    pub icon: String,
    pub color: String,
    pub tint: String,
    #[serde(default)]
    pub image: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub fit: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub action: Option<Action>,
}
fn id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.bytes()
            .all(|x| x.is_ascii_alphanumeric() || x == b'-' || x == b'_')
}
fn color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
}
impl Deck {
    pub fn validate(&self) -> io::Result<()> {
        if !color(&self.bg)
            || !(0..=24).contains(&self.gap)
            || !(0..=42).contains(&self.radius)
            || !(1..=16).contains(&self.pages.len())
        {
            return Err(invalid("덱 설정을 확인해 주세요."));
        }
        let mut ids = HashSet::new();
        for page in &self.pages {
            if !id(&page.id)
                || !ids.insert(&page.id)
                || page.name.trim().is_empty()
                || page.name.len() > 72
                || page.app.len() > 180
                || page.items.len() > 100
            {
                return Err(invalid("페이지 이름이나 항목 수를 확인해 주세요."));
            }
            for t in &page.items {
                if !id(&t.id)
                    || !ids.insert(&t.id)
                    || !id(&t.icon)
                    || !color(&t.tint)
                    || !color(&t.color)
                    || t.label.len() > 180
                    || !(40..=1000).contains(&t.w)
                    || !(40..=600).contains(&t.h)
                    || !(0..=1000 - t.w).contains(&t.x)
                    || !(0..=600 - t.h).contains(&t.y)
                {
                    return Err(invalid("버튼 위치나 크기가 범위를 벗어났습니다."));
                }
                if !matches!(t.fit.as_str(), "" | "cover" | "contain" | "fill") {
                    return Err(invalid("미디어 맞춤 설정을 확인해 주세요."));
                }
                if !t.image.is_empty()
                    && !(t.kind == "photo" && crate::media::valid(&t.image))
                    && (!t.image.starts_with("data:image/jpeg;base64,")
                        || t.image.len() > 1_500_000)
                {
                    return Err(invalid("이미지를 다시 선택해 주세요."));
                }
                match (&*t.kind, &t.action) {
                    ("button", Some(a)) => a
                        .validate()
                        .map_err(|e| invalid(format!("{} · {} · {}", page.name, t.label, e)))?,
                    ("clock" | "media" | "photo" | "cpu" | "gpu" | "ram" | "tabs", None) => (),
                    _ => return Err(invalid("지원하지 않는 버튼 또는 위젯입니다.")),
                }
            }
        }
        if serde_json::to_vec(self)?.len() > 5_000_000 {
            return Err(invalid(
                "덱 설정이 5 MB를 넘었습니다. 아이콘이나 기존 사진을 줄여 주세요.",
            ));
        }
        Ok(())
    }
    pub fn references(&self, name: &str) -> bool {
        self.pages
            .iter()
            .flat_map(|p| &p.items)
            .any(|t| t.kind == "photo" && t.image.strip_prefix("asset:") == Some(name))
    }
    // Never transmit private launcher arguments, typed text or foreground app rules.
    pub fn public(&self) -> Self {
        let mut d = self.clone();
        for page in &mut d.pages {
            page.app.clear();
            for t in &mut page.items {
                t.action = None;
            }
        }
        d
    }
    pub fn resolve(&self, item: &str, key: &str) -> Option<Action> {
        let t = self
            .pages
            .iter()
            .flat_map(|p| &p.items)
            .find(|t| t.id == item)?;
        match (&*t.kind, key) {
            ("button", "") => t.action.clone(),
            ("media", "play_pause" | "previous" | "next") => {
                Some(Action::Media { key: key.into() })
            }
            _ => None,
        }
    }
    pub fn automatic(&self, exe: &str) -> Option<&str> {
        if exe.is_empty() {
            return None;
        }
        self.pages
            .iter()
            .find(|p| p.app.split(',').any(|s| s.trim().eq_ignore_ascii_case(exe)))
            .map(|p| p.id.as_str())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn demo() -> Deck {
        serde_json::from_str(include_str!("../default.json")).unwrap()
    }
    #[test]
    fn clean() {
        let deck = demo();
        deck.validate().unwrap();
        assert!(!serde_json::to_string(&deck.public())
            .unwrap()
            .contains("\"action\":"));
        assert!(deck.resolve("unknown", "").is_none());
        let media = deck.pages[0]
            .items
            .iter()
            .find(|t| t.kind == "media")
            .unwrap();
        assert!(deck.resolve(&media.id, "play_pause").is_some());
        assert!(deck.resolve(&media.id, "volume_up").is_none());
    }
    #[test]
    fn invalid_deck() {
        let mut d = demo();
        let t = d.pages[0].items[0].clone();
        d.pages[0].items.push(t);
        assert!(d.validate().is_err());
        d.pages[0].items.pop();
        d.pages[0].items[0].x = i32::MAX;
        assert!(d.validate().is_err());
    }
    #[test]
    fn app_switch() {
        let mut d = demo();
        d.pages[1].app = "steam.exe, GAME.EXE".into();
        assert_eq!(d.automatic("game.exe"), Some(d.pages[1].id.as_str()));
        assert_eq!(d.automatic("notepad.exe"), None);
    }
}
