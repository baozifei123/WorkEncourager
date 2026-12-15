/// Embedded 75 studio-grade 270x360 WebP sprites (~1.65 MiB total) for zero-IO native rendering.
pub fn builtin_sprite_webp(skin: &str, pose: &str) -> &'static [u8] {
    match (skin, pose) {
        // Default skin (15 poses)
        ("default", "working") => include_bytes!("../assets/pet/whale-working.webp"),
        ("default", "sprint") => include_bytes!("../assets/pet/whale-sprint.webp"),
        ("default", "celebrate") => include_bytes!("../assets/pet/whale-celebrate.webp"),
        ("default", "tired") => include_bytes!("../assets/pet/whale-tired.webp"),
        ("default", "wave") => include_bytes!("../assets/pet/whale-wave.webp"),
        ("default", "fight") => include_bytes!("../assets/pet/whale-fight.webp"),
        ("default", "blink") => include_bytes!("../assets/pet/whale-blink.webp"),
        ("default", "ai-busy") => include_bytes!("../assets/pet/whale-ai-busy.webp"),
        ("default", "ai-overheat") => include_bytes!("../assets/pet/whale-ai-overheat.webp"),
        ("default", "coffee") => include_bytes!("../assets/pet/whale-coffee.webp"),
        ("default", "chill") => include_bytes!("../assets/pet/whale-chill.webp"),
        ("default", "night") => include_bytes!("../assets/pet/whale-night.webp"),
        ("default", "nap") => include_bytes!("../assets/pet/whale-nap.webp"),
        ("default", "snack") => include_bytes!("../assets/pet/whale-snack.webp"),
        ("default", _) => include_bytes!("../assets/pet/whale-character.webp"),

        // Warm assistant skin (15 poses)
        ("warm-assistant", "working") => {
            include_bytes!("../assets/pet/skins/warm-assistant/working.webp")
        }
        ("warm-assistant", "sprint") => {
            include_bytes!("../assets/pet/skins/warm-assistant/sprint.webp")
        }
        ("warm-assistant", "celebrate") => {
            include_bytes!("../assets/pet/skins/warm-assistant/celebrate.webp")
        }
        ("warm-assistant", "tired") => {
            include_bytes!("../assets/pet/skins/warm-assistant/tired.webp")
        }
        ("warm-assistant", "wave") => {
            include_bytes!("../assets/pet/skins/warm-assistant/wave.webp")
        }
        ("warm-assistant", "fight") => {
            include_bytes!("../assets/pet/skins/warm-assistant/fight.webp")
        }
        ("warm-assistant", "blink") => {
            include_bytes!("../assets/pet/skins/warm-assistant/blink.webp")
        }
        ("warm-assistant", "ai-busy") => {
            include_bytes!("../assets/pet/skins/warm-assistant/ai-busy.webp")
        }
        ("warm-assistant", "ai-overheat") => {
            include_bytes!("../assets/pet/skins/warm-assistant/ai-overheat.webp")
        }
        ("warm-assistant", "coffee") => {
            include_bytes!("../assets/pet/skins/warm-assistant/coffee.webp")
        }
        ("warm-assistant", "chill") => {
            include_bytes!("../assets/pet/skins/warm-assistant/chill.webp")
        }
        ("warm-assistant", "night") => {
            include_bytes!("../assets/pet/skins/warm-assistant/night.webp")
        }
        ("warm-assistant", "nap") => {
            include_bytes!("../assets/pet/skins/warm-assistant/nap.webp")
        }
        ("warm-assistant", "snack") => {
            include_bytes!("../assets/pet/skins/warm-assistant/snack.webp")
        }
        ("warm-assistant", _) => {
            include_bytes!("../assets/pet/skins/warm-assistant/character.webp")
        }

        // Armored whale skin (15 poses)
        ("armored-whale", "working") => {
            include_bytes!("../assets/pet/skins/armored-whale/working.webp")
        }
        ("armored-whale", "sprint") => {
            include_bytes!("../assets/pet/skins/armored-whale/sprint.webp")
        }
        ("armored-whale", "celebrate") => {
            include_bytes!("../assets/pet/skins/armored-whale/celebrate.webp")
        }
        ("armored-whale", "tired") => {
            include_bytes!("../assets/pet/skins/armored-whale/tired.webp")
        }
        ("armored-whale", "wave") => {
            include_bytes!("../assets/pet/skins/armored-whale/wave.webp")
        }
        ("armored-whale", "fight") => {
            include_bytes!("../assets/pet/skins/armored-whale/fight.webp")
        }
        ("armored-whale", "blink") => {
            include_bytes!("../assets/pet/skins/armored-whale/blink.webp")
        }
        ("armored-whale", "ai-busy") => {
            include_bytes!("../assets/pet/skins/armored-whale/ai-busy.webp")
        }
        ("armored-whale", "ai-overheat") => {
            include_bytes!("../assets/pet/skins/armored-whale/ai-overheat.webp")
        }
        ("armored-whale", "coffee") => {
            include_bytes!("../assets/pet/skins/armored-whale/coffee.webp")
        }
        ("armored-whale", "chill") => {
            include_bytes!("../assets/pet/skins/armored-whale/chill.webp")
        }
        ("armored-whale", "night") => {
            include_bytes!("../assets/pet/skins/armored-whale/night.webp")
        }
        ("armored-whale", "nap") => {
            include_bytes!("../assets/pet/skins/armored-whale/nap.webp")
        }
        ("armored-whale", "snack") => {
            include_bytes!("../assets/pet/skins/armored-whale/snack.webp")
        }
        ("armored-whale", _) => {
            include_bytes!("../assets/pet/skins/armored-whale/character.webp")
        }

        // Cyber whale skin (15 poses)
        ("cyber-whale", "working") => {
            include_bytes!("../assets/pet/skins/cyber-whale/working.webp")
        }
        ("cyber-whale", "sprint") => {
            include_bytes!("../assets/pet/skins/cyber-whale/sprint.webp")
        }
        ("cyber-whale", "celebrate") => {
            include_bytes!("../assets/pet/skins/cyber-whale/celebrate.webp")
        }
        ("cyber-whale", "tired") => {
            include_bytes!("../assets/pet/skins/cyber-whale/tired.webp")
        }
        ("cyber-whale", "wave") => {
            include_bytes!("../assets/pet/skins/cyber-whale/wave.webp")
        }
        ("cyber-whale", "fight") => {
            include_bytes!("../assets/pet/skins/cyber-whale/fight.webp")
        }
        ("cyber-whale", "blink") => {
            include_bytes!("../assets/pet/skins/cyber-whale/blink.webp")
        }
        ("cyber-whale", "ai-busy") => {
            include_bytes!("../assets/pet/skins/cyber-whale/ai-busy.webp")
        }
        ("cyber-whale", "ai-overheat") => {
            include_bytes!("../assets/pet/skins/cyber-whale/ai-overheat.webp")
        }
        ("cyber-whale", "coffee") => {
            include_bytes!("../assets/pet/skins/cyber-whale/coffee.webp")
        }
        ("cyber-whale", "chill") => {
            include_bytes!("../assets/pet/skins/cyber-whale/chill.webp")
        }
        ("cyber-whale", "night") => {
            include_bytes!("../assets/pet/skins/cyber-whale/night.webp")
        }
        ("cyber-whale", "nap") => {
            include_bytes!("../assets/pet/skins/cyber-whale/nap.webp")
        }
        ("cyber-whale", "snack") => {
            include_bytes!("../assets/pet/skins/cyber-whale/snack.webp")
        }
        ("cyber-whale", _) => {
            include_bytes!("../assets/pet/skins/cyber-whale/character.webp")
        }

        // Mecha whale skin (15 poses)
        ("mecha-whale", "working") => {
            include_bytes!("../assets/pet/skins/mecha-whale/working.webp")
        }
        ("mecha-whale", "sprint") => {
            include_bytes!("../assets/pet/skins/mecha-whale/sprint.webp")
        }
        ("mecha-whale", "celebrate") => {
            include_bytes!("../assets/pet/skins/mecha-whale/celebrate.webp")
        }
        ("mecha-whale", "tired") => {
            include_bytes!("../assets/pet/skins/mecha-whale/tired.webp")
        }
        ("mecha-whale", "wave") => {
            include_bytes!("../assets/pet/skins/mecha-whale/wave.webp")
        }
        ("mecha-whale", "fight") => {
            include_bytes!("../assets/pet/skins/mecha-whale/fight.webp")
        }
        ("mecha-whale", "blink") => {
            include_bytes!("../assets/pet/skins/mecha-whale/blink.webp")
        }
        ("mecha-whale", "ai-busy") => {
            include_bytes!("../assets/pet/skins/mecha-whale/ai-busy.webp")
        }
        ("mecha-whale", "ai-overheat") => {
            include_bytes!("../assets/pet/skins/mecha-whale/ai-overheat.webp")
        }
        ("mecha-whale", "coffee") => {
            include_bytes!("../assets/pet/skins/mecha-whale/coffee.webp")
        }
        ("mecha-whale", "chill") => {
            include_bytes!("../assets/pet/skins/mecha-whale/chill.webp")
        }
        ("mecha-whale", "night") => {
            include_bytes!("../assets/pet/skins/mecha-whale/night.webp")
        }
        ("mecha-whale", "nap") => {
            include_bytes!("../assets/pet/skins/mecha-whale/nap.webp")
        }
        ("mecha-whale", "snack") => {
            include_bytes!("../assets/pet/skins/mecha-whale/snack.webp")
        }
        ("mecha-whale", _) => {
            include_bytes!("../assets/pet/skins/mecha-whale/character.webp")
        }

        _ => include_bytes!("../assets/pet/whale-character.webp"),
    }
}
