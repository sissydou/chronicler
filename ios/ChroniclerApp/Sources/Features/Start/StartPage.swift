import SwiftUI

/// Sets up a new story: who, where, and how it begins.
struct StartPage: View {
    private enum Mode: String {
        case solo, group, story
    }

    private static let own = "own"
    private static let none = "none"

    /// Who was chosen before coming here.
    let first: String?
    let story: Bool

    @Environment(AppState.self) private var app
    @Environment(Router.self) private var router
    @State private var mode = Mode.solo
    @State private var who: [String] = []
    @State private var world = StartPage.own
    @State private var persona: String?
    @State private var pace: String?
    @State private var heat: String?
    @State private var greeting = 0
    @State private var note = ""
    @State private var title = ""
    @State private var opening = ""
    @State private var isBusy = false
    @State private var isSetUp = false

    var body: some View {
        Screen(title: "开一局") {
            EmptyView()
        } content: {
            VStack(spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 24) {
                        stage
                        modes.padding(.horizontal, 12)
                        Group {
                            if mode == .story { storyFields } else { people }
                        }
                        .padding(.horizontal, 14)
                        rules.padding(.horizontal, 12)
                    }
                    .padding(.bottom, 24)
                }
                .scrollDismissesKeyboard(.interactively)
                goBar
            }
        }
        .onAppear(perform: setUp)
    }

    private func setUp() {
        guard !isSetUp else { return }
        isSetUp = true
        let start = first ?? choices.first?.id
        who = start.map { [$0] } ?? []
        mode = story || start == nil ? .story : .solo
    }

    // MARK: - What was chosen

    /// Narrators of free stories are not offered, unless one was asked for.
    private var choices: [Card] { app.people.filter { !$0.isStory || $0.id == first } }
    private var cast: [Card] { mode == .story ? [] : who.compactMap { app.card($0) } }
    private var lead: Card? { cast.first }
    private var isReady: Bool { mode == .story || cast.count >= (mode == .group ? 2 : 1) }

    private var greetings: [String] { lead?.greetings ?? [] }
    /// The chosen first line. -1 when the player begins.
    private var opens: Int {
        if greetings.indices.contains(greeting) { return greeting }
        return greetings.isEmpty || greeting == -1 ? -1 : 0
    }

    private var chosenPace: String {
        pace ?? Builtin.find(lead?.builtin)?.pace ?? app.settings.text("default_preset_id") ?? "slow_burn"
    }

    private var chosenHeat: String { heat ?? app.settings.text("default_intensity_id") ?? "neutral" }
    private var me: Persona { app.settings.personas.first { $0.id == persona } ?? app.me }
    private var ownWorlds: [World] { app.worldNames(lead?.worldIds) }

    // MARK: - Stage

    private var stage: some View {
        ZStack {
            Color(hex: lead?.colorHex ?? "#9AD65A")
            Dots(strength: 0.4)
            if let backdrop = cast.compactMap({ $0.backdrop }).first {
                GeometryReader { box in
                    Image(backdrop).resizable().scaledToFill().frame(width: box.size.width, height: box.size.height).clipped()
                }
            }
            ForEach(Array(cast.prefix(4).enumerated()), id: \.element.id) { i, card in
                Standing(card: card, mood: .smile, height: 1.5, top: 0.08, center: spot(i), poster: 0.78)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
            if mode == .story {
                Text(title.trimmed.isEmpty ? "未命名的故事" : title)
                    .font(.poster(44))
                    .multilineTextAlignment(.center)
                    .minimumScaleFactor(0.5)
                    .foregroundStyle(Tint.night)
                    .padding(.horizontal, 24)
            }
        }
        .frame(height: 250)
        .clipShape(Foot(drop: 24))
        .animation(.easeOut(duration: 0.26), value: who)
        .animation(.easeOut(duration: 0.26), value: mode)
        .accessibilityHidden(true)
    }

    /// People stand evenly across the stage.
    private func spot(_ i: Int) -> CGFloat {
        CGFloat(i + 1) / CGFloat(min(cast.count, 4) + 1)
    }

    private var modes: some View {
        HStack(spacing: -4) {
            modeTab(.solo, "单独聊", "只有你们俩", isOpen: !choices.isEmpty)
            modeTab(.group, "几个人一起", "轮流说话", isOpen: choices.count > 1)
            modeTab(.story, "自由故事", "旁白带着走", isOpen: true)
        }
    }

    private func modeTab(_ one: Mode, _ name: String, _ hint: String, isOpen: Bool) -> some View {
        let on = mode == one
        return Button {
            Feel.tap()
            mode = one
            if one == .solo { who = Array((who.isEmpty ? choices.prefix(1).map { $0.id } : who).prefix(1)) }
        } label: {
            VStack(spacing: 2) {
                Text(name).font(.text(16, .black)).lineLimit(1).minimumScaleFactor(0.7)
                Text(hint).font(.text(12)).lineLimit(1).minimumScaleFactor(0.7)
            }
            .foregroundStyle(on ? Tint.onSolid : Tint.ink)
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 66)
            .background(on ? Tint.solid : Tint.panel, in: Slant(lean: 12))
        }
        .buttonStyle(PressButton())
        .disabled(!isOpen)
        .opacity(isOpen ? 1 : 0.45)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    // MARK: - Who

    private static let faces = [GridItem(.adaptive(minimum: 84), spacing: 8)]

    private var people: some View {
        VStack(alignment: .leading, spacing: 10) {
            Caption(mode == .group ? "谁来，选两个以上" : "和谁聊")
            LazyVGrid(columns: Self.faces, spacing: 10) {
                ForEach(choices) { face($0) }
                Button { router.open(.importCards) } label: {
                    Image(systemName: "plus")
                        .font(.text(24, .bold))
                        .foregroundStyle(Tint.ink)
                        .frame(width: 76, height: 76)
                        .overlay { RoundedRectangle(cornerRadius: 19).strokeBorder(Tint.edge, style: StrokeStyle(lineWidth: 3, dash: [8, 6])) }
                        .contentShape(Rectangle())
                }
                .buttonStyle(PressButton())
                .frame(maxHeight: .infinity, alignment: .top)
                .padding(.top, 4)
                .accessibilityLabel("导入角色卡")
            }
            Hint(mode == .group ? "先选的那个先开口。进去以后谁说话还能换。" : "点一个，上面就会换人。")
        }
    }

    private func face(_ card: Card) -> some View {
        let on = who.contains(card.id)
        return Button {
            Feel.tap()
            pick(card.id)
        } label: {
            VStack(spacing: 6) {
                FaceTile(card: card, size: 76)
                    .overlay { if on { RoundedRectangle(cornerRadius: 19).strokeBorder(Tint.ink, lineWidth: 4) } }
                Text(card.name)
                    .font(.text(14, on ? .black : .medium))
                    .lineLimit(1)
                    .foregroundStyle(Tint.ink)
            }
            .padding(4)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func pick(_ id: String) {
        if mode != .group {
            who = [id]
        } else if who.contains(id) {
            who.removeAll { $0 == id }
        } else {
            who.append(id)
        }
        greeting = 0
    }

    private var storyFields: some View {
        VStack(alignment: .leading, spacing: 18) {
            Field(label: "故事叫什么", text: $title, placeholder: "未命名的故事")
            Field(label: "从哪里开始", text: $opening, placeholder: "比如：末班缆车停在半山。车厢里只剩你和一盏马灯。", lines: 4)
        }
    }

    // MARK: - How

    private var rules: some View {
        Panel(spacing: 24) {
            if let lead { firstLine(lead) }
            row("在哪个世界", worlds, world) { world = $0 }
            row("你是谁", personas, me.id) { persona = $0 }
            row("节奏", Choices.paces, chosenPace) { pace = $0 }
            VStack(alignment: .leading, spacing: 8) {
                Caption("亲密和激烈的场面怎么写")
                Chips(options: Choices.heats, value: chosenHeat) { heat = $0 }
                Hint(Choices.heats.first { $0.id == chosenHeat }?.hint ?? "")
            }
            Field(label: "悄悄告诉模型的话，可以不写", text: $note, placeholder: "比如：雨别停，信的事慢点说破", hint: "角色会照做，但不会当面提起。", lines: 2)
        }
    }

    private func firstLine(_ card: Card) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Caption("\(card.name)的第一句")
            Chips(options: greetings.indices.map { Option(String($0), "第 \($0 + 1) 条") } + [Option("-1", "我先说")], value: String(opens)) { greeting = Int($0) ?? 0 }
            if opens >= 0 {
                Spoken(text: Words.named(greetings[opens], char: card.name, user: me.name), size: 16)
                    .foregroundStyle(.white)
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Tint.box, in: RoundedRectangle(cornerRadius: 14))
            }
        }
    }

    private func row(_ title: String, _ options: [Option], _ value: String, pick: @escaping @MainActor (String) -> Void) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Caption(title)
            Picker(title: title, options: options, value: value, pick: pick)
        }
    }

    private var worlds: [Option] {
        var out: [Option] = []
        if mode == .story {
            out.append(Option(Self.own, "不放进世界"))
        } else {
            let names = ownWorlds.map { $0.name }.joined(separator: "、")
            out.append(Option(Self.own, names.isEmpty ? "没有世界" : names, "TA 本来就住在这里"))
            if !ownWorlds.isEmpty { out.append(Option(Self.none, "不放进世界")) }
        }
        let others = app.worlds.filter { !(ownWorlds.count == 1 && ownWorlds[0].id == $0.id) }
        return out + others.map { Option($0.id, $0.name, $0.description.map { String($0.prefix(44)) }) }
    }

    private var personas: [Option] {
        let all = app.settings.personas
        return (all.isEmpty ? [app.me] : all).map { Option($0.id, $0.name, String($0.description.prefix(60))) }
    }

    // MARK: - Go

    private var summary: String {
        if mode == .story { return title.trimmed.isEmpty ? "未命名的故事" : title.trimmed }
        if cast.isEmpty { return "先选一个人" }
        let names = cast.map { $0.name }.joined(separator: "、")
        let place = world == Self.own ? ownWorlds.first : app.worlds.first { $0.id == world }
        return names + (place.map { "，在\($0.name)" } ?? "")
    }

    private var goBar: some View {
        HStack(spacing: 14) {
            Text(summary)
                .font(.text(16, .bold))
                .lineLimit(2)
                .foregroundStyle(Tint.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button {
                Task { await begin() }
            } label: {
                HStack(spacing: 10) {
                    if isBusy { BusyDots() }
                    Text("开始")
                }
                .frame(minWidth: 80)
            }
            .buttonStyle(InkButton(kind: .solid, height: 54))
            .disabled(!isReady || isBusy)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(Tint.panel.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Rectangle().fill(Tint.ink).frame(height: 2) }
    }

    private func begin() async {
        isBusy = true
        defer { isBusy = false }
        var game: [String: JSONValue] = [
            "preset_id": .string(chosenPace),
            "intensity_id": .string(chosenHeat),
        ]
        if app.settings.personas.contains(where: { $0.id == me.id }) { game["persona_id"] = .string(me.id) }
        if !note.trimmed.isEmpty { game["author_note"] = .string(note.trimmed) }
        if world == Self.none { game["world_ids"] = .array([]) } else if world != Self.own { game["world_ids"] = .array([.string(world)]) }
        if mode == .story {
            let name = title.trimmed.isEmpty ? "未命名的故事" : title.trimmed
            let start = opening.trimmed
            game["title"] = .string(name)
            game["story"] = .object([
                "title": .string(name),
                "description": .string("自由故事，由旁白讲述"),
                "scenario": .string(start),
                "greeting": .string(start.isEmpty ? "*故事开始了。你到了一个陌生的地方。说说你看见了什么，你是谁，为什么会来。这个世界会回应你。*" : start),
            ])
        } else {
            game["character_ids"] = .array(cast.map { .string($0.id) })
            game["greeting_index"] = .number(Double(opens))
        }
        do {
            try await app.start(game)
        } catch {
            app.overlays.say(error)
        }
    }
}
