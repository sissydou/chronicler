import SwiftUI

/// Who speaks, who takes notes, who looks at pictures, and where they live.
struct ModelSettings: View {
    private static let same = "same"
    private static let none = "none"

    @Environment(AppState.self) private var app
    @State private var open: String?

    private var settings: Settings { app.settings }
    private var real: [Provider] { settings.realProviders }

    private var choices: [Option] {
        real.map { Option($0.id, $0["model"].isEmpty ? $0.label : $0["model"], $0.label) }
    }

    /// Everyone but the one who already speaks.
    private var others: [Option] { choices.filter { $0.id != settings.talking?.id } }

    var body: some View {
        if settings.talking == nil {
            Note(text: real.isEmpty ? "还没接上模型，没人能回你的话。在下面添加一个服务商。" : "服务商有了，但还没选谁来说话。在「说话」里挑一个。")
        }
        if !real.isEmpty { jobs }
        HStack {
            Heading(text: "服务商", size: 26)
            Spacer()
            Button("添加") { add() }.buttonStyle(InkButton(kind: .solid, height: 46))
        }
        .padding(.top, 8)
        if real.isEmpty { Hint("还没有。") }
        ForEach(real) { provider in
            ProviderPanel(provider: provider, jobs: jobs(of: provider), isOpen: open == provider.id) { open = open == provider.id ? nil : provider.id }
                .id(provider.id)
        }
        Hint("模型由服务器去连，所以地址要从服务器那边看。和网页共用一份，想测试连接、看有哪些模型，去网页的设置里。")
    }

    // MARK: - Three jobs

    private var jobs: some View {
        VStack(spacing: 14) {
            Job(name: "说话", color: Tint.hot, what: "扮演角色，写每一句回复。用你最好的那个。", note: settings.talking.map(Self.place) ?? "先在下面添加服务商。") {
                Picker(title: "说话", options: choices, value: settings.talking?.id ?? "", shown: settings.talking == nil ? "还没有人" : nil) { id in
                    app.change { $0.setTalking(id) }
                }
            }
            Job(name: "记事", color: Tint.mint, what: "回复之后记事实、更新场景、写梗概。", note: settings.writing == nil ? "省事，但每轮会慢一些。" : "小而快就好，4B 以上比较稳。") {
                Picker(title: "记事", options: [Option(Self.same, "和说话用同一个")] + others, value: settings.writing?.id ?? Self.same) { id in
                    app.change { $0.fields["extraction_provider_id"] = id == Self.same ? .null : .string(id) }
                }
            }
            Job(name: "看图", color: Tint.peach, what: "把你发的图写成一句描述，只有描述进故事。", note: lookNote) {
                Picker(title: "看图", options: [Option(Self.none, "不看图"), Option(Self.same, "和说话用同一个")] + others, value: looking, pick: look)
            }
        }
    }

    private static func place(_ provider: Provider) -> String {
        provider.isAtHome ? "在你自己的机器或局域网里，内容不外传。" : "对话会发给 \(provider.host)。"
    }

    private var looking: String {
        settings.looking?.id ?? (settings.canSee ? Self.same : Self.none)
    }

    private var lookNote: String {
        if settings.looking != nil { return "这个模型得能读图。" }
        return settings.canSee ? "说话的模型得能读图。" : "关着，发图按钮会隐藏。"
    }

    private func look(_ id: String) {
        let talking = settings.talking?.id
        app.change { next in
            guard id == Self.same || id == Self.none else {
                next.setRole("vision", id)
                return
            }
            next.setRole("vision", nil)
            next.providers = next.providers.map { provider in
                guard provider.id == talking else { return provider }
                var own = provider
                own.setFlag("supports_vision", id == Self.same)
                return own
            }
        }
    }

    private func jobs(of provider: Provider) -> [(name: String, color: Color)] {
        var out: [(name: String, color: Color)] = []
        if provider.id == settings.talking?.id { out.append(("说话", Tint.hot)) }
        if provider.id == (settings.writing ?? settings.talking)?.id { out.append(("记事", Tint.mint)) }
        if settings.canSee, provider.id == (settings.looking ?? settings.talking)?.id { out.append(("看图", Tint.peach)) }
        return out
    }

    private func add() {
        app.overlays.choose("选一种", from: Provider.templates.map { $0.option }) { id in
            guard let made = Provider.templates.first(where: { $0.option.id == id })?.make() else { return }
            let isFirst = settings.talking == nil
            app.change {
                $0.providers += [made]
                if isFirst { $0.setTalking(made.id) }
            }
            open = made.id
        }
    }
}

private struct Job<Control: View>: View {
    let name: String
    let color: Color
    let what: String
    let note: String
    @ViewBuilder var control: Control

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(name)
                .font(.poster(28))
                .foregroundStyle(Tint.night)
                .padding(.horizontal, 16)
                .padding(.vertical, 9)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background {
                    ZStack {
                        color
                        Dots(strength: 0.4)
                    }
                }
            VStack(alignment: .leading, spacing: 10) {
                Text(what).font(.text(15, .medium)).lineSpacing(4).foregroundStyle(Tint.ink)
                control
                Hint(note)
            }
            .padding(16)
        }
        .background(Tint.panel)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

/// One service: what it does here, and the fields to reach it.
private struct ProviderPanel: View {
    let provider: Provider
    let jobs: [(name: String, color: Color)]
    let isOpen: Bool
    let toggle: () -> Void

    @Environment(AppState.self) private var app
    /// What is being typed, until it is saved.
    @State private var draft: Provider?
    @State private var numbers: [String: String] = [:]

    private static let tuning: [(key: String, label: String, hint: String, kinds: [String])] = [
        ("max_response_tokens", "回复最长写多少 token", "由服务器决定", []),
        ("context_window", "上下文窗口，token", "由服务器决定", ["ollama"]),
        ("temperature", "温度", "0.9", []),
        ("top_p", "top_p", "0.95", []),
        ("repetition_penalty", "重复惩罚", "1.1", ["ollama"]),
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 5) {
                    Flow(spacing: 6) {
                        Text(provider.label).font(.text(18, .black)).foregroundStyle(Tint.ink)
                        ForEach(jobs, id: \.name) { Badge(text: $0.name, color: $0.color) }
                    }
                    Hint(status)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Button(isOpen ? "收起" : isFilled ? "修改" : "去填写", action: toggle)
                    .buttonStyle(InkButton(kind: isOpen || isFilled ? .plain : .solid, height: 46))
            }
            if isOpen { fields }
        }
        .padding(16)
        .background(Tint.panel, in: RoundedRectangle(cornerRadius: 16))
        .onChange(of: isOpen, initial: true) { _, now in
            if now { begin() } else { draft = nil }
        }
    }

    private var isFilled: Bool { !provider["model"].isEmpty && !provider.needsKey }

    private var status: String {
        if provider.needsKey { return "还没填密钥。用了它，对话会发给 \(provider.host)。" }
        return provider["model"].isEmpty ? "还没选模型。" : provider["model"]
    }

    private func begin() {
        draft = provider
        draft?["api_key"] = ""
        numbers = [:]
        for item in Self.tuning {
            if let value = provider.number(item.key) { numbers[item.key] = value == value.rounded() ? String(Int(value)) : String(value) }
        }
    }

    private func text(_ key: String) -> Binding<String> {
        Binding(get: { draft?[key] ?? "" }, set: { draft?[key] = $0 })
    }

    private func number(_ key: String) -> Binding<String> {
        Binding(get: { numbers[key] ?? "" }, set: { numbers[key] = $0 })
    }

    private var fields: some View {
        VStack(alignment: .leading, spacing: 18) {
            Rule()
            Field(label: "叫它什么", text: text("label"))
            if provider.kind != "gemini" {
                Field(label: "地址", text: text("base_url"), placeholder: provider.address, hint: provider.kind == "anthropic" ? "留空就用官方地址。" : nil, exact: true)
                    .keyboardType(.URL)
            }
            Field(label: "密钥", text: text("api_key"), placeholder: provider.hasKey ? "填过了，不改就空着" : "", hint: provider.kind == "ollama" ? "一般不用填。" : "存在你的服务器上，不会再发回手机。", secret: true, exact: true)
            Field(label: "模型", text: text("model"), exact: true)
            if provider.kind == "ollama" || provider.kind == "openai-compat" {
                SettingRow(title: "关闭思考，回复会快很多", hint: "给会先思考再回答的模型用。开着的话，有的会把整段回复都花在思考上，最后什么也没说。") {
                    Switch(label: "关闭思考", on: draft?.flag("disable_thinking") ?? false) { draft?.setFlag("disable_thinking", $0) }
                }
            }
            DisclosureGroup {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(Self.tuning.filter { $0.kinds.isEmpty || $0.kinds.contains(provider.kind) }, id: \.key) { item in
                        Field(label: item.label, text: number(item.key), placeholder: item.hint, exact: true)
                            .keyboardType(.decimalPad)
                    }
                }
                .padding(.top, 12)
            } label: {
                Caption("长度、温度和采样").frame(minHeight: 44)
            }
            .tint(Tint.ink)
            HStack(spacing: 18) {
                Button("保存", action: save).buttonStyle(InkButton(kind: .solid, height: 48))
                Button("移除这个服务商", action: remove).buttonStyle(LinkButton(color: Tint.danger))
            }
        }
    }

    private func save() {
        guard let draft else { return }
        // The rest may have changed meanwhile, so only these fields are written.
        var next = provider
        // An untouched key isn't sent: the server keeps the one it has.
        let key = draft["api_key"].trimmed
        next.fields["api_key"] = key.isEmpty ? nil : .string(key)
        for name in ["base_url", "model", "label"] where draft.fields[name] != nil {
            let value = draft[name].trimmed
            // Without an address the server uses the service's usual one.
            next.fields[name] = name == "base_url" && value.isEmpty ? nil : .string(value)
        }
        if let quiet = draft.fields["disable_thinking"] { next.fields["disable_thinking"] = quiet }
        for item in Self.tuning {
            let typed = (numbers[item.key] ?? "").trimmed
            if typed.isEmpty {
                next.setNumber(item.key, nil)
            } else if let value = Double(typed) {
                next.setNumber(item.key, value)
            } else {
                app.overlays.say("「\(item.label)」那里不是数字。")
                return
            }
        }
        app.change { settings in
            settings.providers = settings.providers.map { $0.id == next.id ? next : $0 }
        }
        toggle()
        Feel.good()
        app.overlays.say("已保存")
    }

    private func remove() {
        app.overlays.confirm("移除\(provider.label)？", body: "它的密钥也会从服务器上删掉。", action: "移除") {
            app.change { $0.removeProvider(provider.id) }
        }
    }
}
