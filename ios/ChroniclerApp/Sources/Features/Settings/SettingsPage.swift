import SwiftUI

/// The settings. What is about the stories is shared with the web; how the
/// chat looks is kept on this phone.
struct SettingsPage: View {
    private enum Tab: String, CaseIterable {
        case general, models, story, server

        var label: String {
            switch self {
            case .general: return "常规"
            case .models: return "模型"
            case .story: return "扮演"
            case .server: return "服务器"
            }
        }

        var title: String {
            switch self {
            case .models: return "模型与服务商"
            case .story: return "角色扮演"
            default: return label
            }
        }

        /// What Mei has to say about it.
        var words: String {
            switch self {
            case .general: return "对话怎么显示，还有你在故事里叫什么，都在这儿。"
            case .models: return "三份活，可以全交给一个模型，也能分开找人做。"
            case .story: return "想让这个世界记仇，就别关第二个。"
            case .server: return "故事都存在这台服务器上，手机只是来串门的。"
            }
        }
    }

    @Environment(AppState.self) private var app
    @State private var chosen: Tab?

    private var tab: Tab { chosen ?? (app.isMute ? .models : .general) }

    var body: some View {
        Screen(title: "设置", isPlace: true) {
            EmptyView()
        } content: {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    hero
                    VStack(alignment: .leading, spacing: 18) {
                        Heading(text: tab.title)
                        switch tab {
                        case .general: GeneralSettings()
                        case .models: ModelSettings()
                        case .story: StorySettings()
                        case .server: ServerSettings()
                        }
                    }
                    .padding(.horizontal, 12)
                }
                .padding(.bottom, 32)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        // Adding the first model must not turn the page away from its form.
        .onAppear { if chosen == nil { chosen = tab } }
    }

    private var hero: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .topLeading) {
                Cutout(name: "mei", measure: .width(0.56), top: 0.06, center: 0.77)
                Text(tab.words)
                    .font(.text(15, .bold))
                    .lineSpacing(4)
                    .foregroundStyle(Tint.night)
                    .padding(14)
                    .frame(width: 196, alignment: .leading)
                    .background(.white, in: UnevenRoundedRectangle(topLeadingRadius: 14, bottomLeadingRadius: 14, bottomTrailingRadius: 2, topTrailingRadius: 14))
                    .padding(.leading, 16)
                    .padding(.top, 34)
            }
            .frame(height: 190)
            .clipped()
            Tabs(options: Tab.allCases.map { Option($0.rawValue, $0.label) }, value: tab.rawValue) { chosen = Tab(rawValue: $0) }
                .padding(.horizontal, 10)
                .padding(.bottom, 12)
        }
        .background {
            ZStack {
                Color(rgb: 0x5DB9FF)
                Dots(strength: 0.35)
            }
        }
    }
}

// MARK: - General

private struct GeneralSettings: View {
    @Environment(Prefs.self) private var prefs

    var body: some View {
        Panel(spacing: 4) {
            Caption("对话怎么显示").padding(.bottom, 8)
            HStack(alignment: .top, spacing: 10) {
                view("一句一句", "角色站在场景里，台词翻着看。", scroll: false) { NovelSketch() }
                view("整段滚动", "像聊天记录，适合读长段落。", scroll: true) { ScrollSketch() }
            }
            SettingRow(title: "自动播放的快慢", hint: "每句停多久看长短，这里是整体调快调慢。", stacked: true) {
                Chips(options: Prefs.paces, value: prefs.pace) { prefs.pace = $0 }
            }
            Rule()
            SettingRow(title: "角色会换表情", hint: "每句台词配一个表情。没有的表情，用“平静”代替。") {
                Switch(label: "角色会换表情", on: prefs.faces) { prefs.faces = $0 }
            }
            Rule()
            SettingRow(title: "没有立绘的时候", stacked: true) {
                Picker(title: "没有立绘的时候", options: Prefs.stands, value: prefs.stand) { prefs.stand = $0 }
            }
            Rule()
            SettingRow(title: "主题", hint: "只影响这台手机。", stacked: true) {
                Chips(options: Prefs.looks, value: prefs.look) { prefs.look = $0 }
            }
        }
        PersonaSettings()
    }

    private func view<Sketch: View>(_ title: String, _ hint: String, scroll: Bool, @ViewBuilder _ sketch: () -> Sketch) -> some View {
        let on = prefs.scroll == scroll
        return Button {
            Feel.tap()
            prefs.scroll = scroll
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                sketch()
                    .frame(height: 96)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                Text(title).font(.text(16, .black))
                Text(hint).font(.text(13)).foregroundStyle(Tint.muted).multilineTextAlignment(.leading)
            }
            .foregroundStyle(Tint.ink)
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(on ? Tint.ink : Tint.line, lineWidth: on ? 4 : 2) }
            .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

private struct NovelSketch: View {
    var body: some View {
        ZStack(alignment: .bottom) {
            GeometryReader { box in
                Image("bookstore").resizable().scaledToFill().frame(width: box.size.width, height: box.size.height).clipped()
            }
            Cutout(name: "ren-smile", measure: .height(1.5), top: 0.08)
            VStack(alignment: .leading, spacing: 5) {
                Capsule().fill(.white).frame(width: 84, height: 4)
                Capsule().fill(.white).frame(width: 52, height: 4)
            }
            .padding(8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Tint.night, in: RoundedRectangle(cornerRadius: 6))
            .padding(6)
        }
        .accessibilityHidden(true)
    }
}

private struct ScrollSketch: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            bubble([1, 0.9, 0.5], Tint.panel, Tint.muted)
            bubble([0.8], Tint.night, .white).padding(.leading, 22)
            bubble([0.95, 0.4], Tint.panel, Tint.muted)
        }
        .padding(8)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Tint.line)
        .accessibilityHidden(true)
    }

    private func bubble(_ lines: [CGFloat], _ back: Color, _ front: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(lines.indices, id: \.self) { i in
                Capsule().fill(front).frame(width: 84 * lines[i], height: 3)
            }
        }
        .padding(6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(back, in: RoundedRectangle(cornerRadius: 5))
    }
}

/// Who the player is, in as many stories as they like.
private struct PersonaSettings: View {
    @Environment(AppState.self) private var app
    @State private var open: String?
    @State private var name = ""
    @State private var about = ""

    private var people: [Persona] {
        let all = app.settings.personas
        return all.isEmpty ? [app.me] : all
    }

    var body: some View {
        Panel(spacing: 12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Caption("你是谁")
                    Hint("角色会照这个来认识你，对话里随时能换。")
                }
                Spacer(minLength: 8)
                Button("添加身份", action: add).buttonStyle(InkButton(height: 46))
            }
            ForEach(people) { persona in
                Rule()
                row(persona)
            }
        }
        .onDisappear(perform: fold)
    }

    private func row(_ persona: Persona) -> some View {
        let isMain = persona.id == app.me.id
        let isOpen = open == persona.id
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 8) {
                        Text(persona.name).font(.text(17, .bold)).foregroundStyle(Tint.ink)
                        if isMain { Badge(text: "新对话默认") }
                    }
                    if !isOpen, !persona.description.isEmpty { Hint(persona.description) }
                }
                Spacer(minLength: 0)
                Button(isOpen ? "收起" : "修改") { isOpen ? fold() : unfold(persona) }
                    .buttonStyle(LinkButton())
                    .accessibilityLabel("\(isOpen ? "收起" : "修改")\(persona.name)")
            }
            if isOpen {
                Field(label: "名字", text: $name)
                Field(label: "是个什么样的人", text: $about, placeholder: "比如：来海边小镇住一周的旅人，对旧故事好奇", lines: 3)
                Flow(spacing: 14) {
                    Button("保存", action: fold).buttonStyle(InkButton(kind: .solid, height: 46))
                    if !isMain {
                        Button("新对话都用这个") {
                            fold()
                            app.change { $0.setPersonas($0.personas, main: persona.id) }
                        }
                        .buttonStyle(LinkButton())
                    }
                    if people.count > 1 {
                        Button("删掉这个身份") { remove(persona, isMain: isMain) }.buttonStyle(LinkButton(color: Tint.danger))
                    }
                }
            }
        }
    }

    private func unfold(_ persona: Persona) {
        if open != nil { fold() }
        name = persona.name
        about = persona.description
        open = persona.id
    }

    /// Keeps what was typed.
    private func fold() {
        guard let id = open else { return }
        open = nil
        var next = people
        guard let at = next.firstIndex(where: { $0.id == id }) else { return }
        if !name.trimmed.isEmpty { next[at].name = name.trimmed }
        next[at].description = about.trimmed
        let main = app.me.id
        app.change { $0.setPersonas(next, main: main) }
    }

    private func add() {
        if open != nil { fold() }
        let fresh = Persona(id: "persona-\(UUID().uuidString.prefix(8).lowercased())", name: "新身份", description: "")
        let next = people + [fresh]
        let main = app.me.id
        app.change { $0.setPersonas(next, main: main) }
        unfold(fresh)
    }

    private func remove(_ persona: Persona, isMain: Bool) {
        app.overlays.confirm("删掉「\(persona.name)」？", body: "已经聊过的故事不受影响。", action: "删掉") {
            open = nil
            let rest = people.filter { $0.id != persona.id }
            let main = isMain ? rest.first?.id ?? "" : app.me.id
            app.change { $0.setPersonas(rest, main: main) }
        }
    }
}

// MARK: - Story

private struct StorySettings: View {
    @Environment(AppState.self) private var app

    private static let reaches = [
        Option("off", "不要", "只回你的话"),
        Option("passive", "安静一阵以后", "而且真有要紧的话"),
        Option("aggressive", "想到就说", "有一点话就开口"),
    ]
    private static let waits = [Option("180", "3 分钟"), Option("600", "10 分钟"), Option("1800", "30 分钟"), Option("7200", "2 小时")]

    var body: some View {
        Panel(spacing: 2) {
            row("自动记场景", "每次回复后更新地点、时间、在场的人和你带着的东西。4B 以上的模型比较准。", "scene_tracking", true)
            Rule()
            row("世界会记住你做过的事", "偷窃、谎言、承诺都会记下来，过几轮，知情的人会来提。", "consequences", true)
            Rule()
            row("一直写着“前情提要”", "旧消息会概括成短章节，再长的故事也不会忘了开头。", "story_summary", true)
            Rule()
            row("把性子写进动作里", "角色长出稳定的性子后，提醒模型用动作演出来。", "enact_traits", false)
            Rule()
            SettingRow(title: "角色主动找你", hint: "攒够了想说的话，角色会先开口。只在网页开着的时候有用。", stacked: true) {
                Picker(title: "角色主动找你", options: Self.reaches, value: reach) { id in
                    app.change { $0.fields["proactive_mode"] = .string(id) }
                }
            }
            if reach == "passive" {
                SettingRow(title: "安静多久算久", stacked: true) {
                    Picker(title: "安静多久算久", options: Self.waits, value: wait) { id in
                        app.change { $0.fields["proactive_idle_seconds"] = .number(Double(id) ?? 180) }
                    }
                }
            }
        }
        Hint("改了就会存下来，网页上也跟着变。")
    }

    private var reach: String { app.settings.text("proactive_mode") ?? "off" }
    private var wait: String { String(Int(app.settings.number("proactive_idle_seconds") ?? 180)) }

    private func row(_ title: String, _ hint: String, _ key: String, _ fallback: Bool) -> some View {
        SettingRow(title: title, hint: hint) {
            Switch(label: title, on: app.settings.flag(key, default: fallback)) { on in
                app.change { $0.fields[key] = .bool(on) }
            }
        }
    }
}

// MARK: - Server

private struct ServerSettings: View {
    @Environment(AppState.self) private var app

    var body: some View {
        Panel(spacing: 2) {
            fact("地址", app.address)
            Rule()
            fact("版本", app.health?.version ?? "")
            Rule()
            fact("记忆", memory)
            Rule()
            fact("存着", "\(app.cards.count) 个角色，\(app.saves.count) 份存档")
        }
        Hint("备份、恢复、清空记忆这些，要在网页的设置里做。")
        Button("重新取一遍") {
            Task {
                if await app.refresh() { app.overlays.say("取好了。") }
            }
        }
        .buttonStyle(InkButton(wide: true))
        Button("离开这台服务器") {
            app.overlays.confirm("离开这台服务器？", body: "地址和令牌会从这台手机上删掉。故事都在服务器上，不会丢。", action: "离开") { app.leave() }
        }
        .buttonStyle(LinkButton(color: Tint.danger))
    }

    private var memory: String {
        guard let memory = app.health?.yantrikdb else { return "" }
        if !memory.connected { return "连不上，角色暂时记不住新的事" }
        return memory.mode == "memory" ? "临时的，服务器一重启就忘" : "连着，记得住"
    }

    private func fact(_ name: String, _ value: String) -> some View {
        HStack(alignment: .top, spacing: 16) {
            Text(name).font(.text(15)).foregroundStyle(Tint.muted).frame(width: 52, alignment: .leading)
            Text(value)
                .font(.text(16, .medium))
                .foregroundStyle(Tint.ink)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 12)
    }
}
