import Foundation
import Observation
import SwiftUI

/// What is remembered on this phone only, like the web does per browser.
@Observable
@MainActor
final class Prefs {
    private enum Key {
        static let view = "chronicler.view"
        static let auto = "chronicler.auto"
        static let pace = "chronicler.pace"
        static let faces = "chronicler.faces"
        static let stand = "chronicler.stand"
        static let look = "chronicler.appearance"
    }

    static let paces = [Option("slow", "慢一点"), Option("normal", "正常"), Option("fast", "快一点")]
    static let stands = [Option("card", "整张卡图立起来"), Option("sign", "只用名字立牌")]
    static let looks = [Option("system", "跟着系统"), Option("light", "白天"), Option("dark", "夜里")]

    /// Everything said, top to bottom, instead of a line at a time.
    var scroll: Bool { didSet { UserDefaults.standard.set(scroll ? "scroll" : "novel", forKey: Key.view) } }
    /// Lines play by themselves.
    var auto: Bool { didSet { UserDefaults.standard.set(auto, forKey: Key.auto) } }
    var pace: String { didSet { UserDefaults.standard.set(pace, forKey: Key.pace) } }
    /// Characters change their face with the line.
    var faces: Bool { didSet { UserDefaults.standard.set(faces, forKey: Key.faces) } }
    /// How someone without a drawn picture stands: "card" or "sign".
    var stand: String { didSet { UserDefaults.standard.set(stand, forKey: Key.stand) } }
    /// "system", "light" or "dark"
    var look: String { didSet { UserDefaults.standard.set(look, forKey: Key.look) } }

    init() {
        let store = UserDefaults.standard
        scroll = store.string(forKey: Key.view) == "scroll"
        auto = store.bool(forKey: Key.auto)
        pace = store.string(forKey: Key.pace) ?? "normal"
        faces = store.object(forKey: Key.faces) as? Bool ?? true
        stand = store.string(forKey: Key.stand) ?? "card"
        look = store.string(forKey: Key.look) ?? "system"
    }

    var scheme: ColorScheme? {
        switch look {
        case "light": return .light
        case "dark": return .dark
        default: return nil
        }
    }

    /// How much longer or shorter a line stays when it plays by itself.
    var slowness: Double {
        switch pace {
        case "slow": return 1.6
        case "fast": return 0.6
        default: return 1
        }
    }
}
