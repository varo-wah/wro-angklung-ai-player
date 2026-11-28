// Render from the frontend directory with: swift scripts/render-viva-backing.swift
// macOS AVFoundation's stock General MIDI instruments. No record or vocal audio.
import AVFoundation
import Foundation

struct Score: Decodable {
    struct Note: Decodable { let role: String; let beat: Double; let note: String; let duration_beats: Double }
    let notes: [Note]
}

enum Voice: Int, CaseIterable {
    case cello, violas, pizzicato, strings, bass, piano, drums
    var patch: (program: UInt8, volume: Float, pan: Float) {
        switch self {
        case .cello: return (42, 0.74, -0.12)
        case .violas: return (41, 0.66, 0.26)
        case .pizzicato: return (45, 0.51, -0.34)
        case .strings: return (49, 0.50, 0.07)
        case .bass: return (33, 0.69, 0.0)
        case .piano: return (0, 0.39, -0.27)
        case .drums: return (0, 0.70, 0.0)
        }
    }
}

struct Attack {
    let beat: Double, length: Double, voice: Voice, note: UInt8, velocity: UInt8
}

struct Chord {
    let bass: Int, low: Int, middle: Int, high: Int
}

func arrange(_ score: Score) -> [Attack] {
    var notes = [Attack]()
    func play(_ voice: Voice, _ note: Int, _ beat: Double, _ duration: Double, _ velocity: Int) {
        notes.append(Attack(beat: beat, length: duration, voice: voice, note: UInt8(note), velocity: UInt8(velocity)))
    }

    // The imported rack arrangement is already transposed into C. Read each
    // bar's actual bass, including the two breaks in the ordinary four-bar form.
    let harmony = [
        "F4": Chord(bass: 41, low: 53, middle: 57, high: 60),
        "G3": Chord(bass: 43, low: 50, middle: 55, high: 59),
        "C4": Chord(bass: 36, low: 52, middle: 55, high: 60),
        "A3": Chord(bass: 45, low: 52, middle: 57, high: 60),
    ]
    let roots = score.notes.filter { $0.role == "accompaniment" && $0.beat.truncatingRemainder(dividingBy: 4) == 0 }
    for root in roots {
        let bar = Int(root.beat / 4)
        let start = root.beat
        guard let chord = harmony[root.note] else { preconditionFailure("Unknown chord at bar \(bar + 1)") }
        if bar == 127 {
            for (beat, tones) in [(508.0, [45, 52, 57]), (511.0, [36, 52, 55])] {
                play(.bass, tones[0], beat, 0.32, 73)
                play(.cello, tones[1], beat, 0.30, 76)
                play(.violas, tones[2], beat + 0.008, 0.29, 70)
                play(.piano, tones[2], beat, 0.30, 58)
            }
            continue
        }
        let refrain = (40..<56).contains(bar) || (80..<96).contains(bar) || (112..<126).contains(bar)
        let breakdown = (96..<104).contains(bar)
        let verse = bar >= 8 && !breakdown
        let energy = refrain ? 8 : (breakdown ? -8 : 0)
        // Alternating bow lengths and offbeat responses leave holes for the lead.
        let strokes: [(Double, Double, Int)] = bar.isMultiple(of: 2)
            ? [(0,0.56,82),(1,0.40,68),(2,0.65,78),(3,0.30,73),(3.5,0.31,67)]
            : [(0.5,0.37,78),(1.5,0.31,70),(2,0.53,80),(3,0.61,68)]
        for (index, stroke) in strokes.enumerated() {
            let (beat, duration, velocity) = stroke
            if breakdown && index.isMultiple(of: 2) == false { continue }
            play(.cello, chord.low, start + beat, duration, velocity + energy)
            play(.violas, chord.middle, start + beat + 0.009, duration * 0.93, velocity + energy - 8)
            if refrain || (bar < 8 && index == 0) {
                play(.violas, chord.high, start + beat + 0.016, duration * 0.85, velocity - 13)
            }
        }
        play(.bass, chord.bass, start, breakdown ? 2.8 : 1.24, 77 + energy)
        if !breakdown { play(.bass, chord.bass, start + 2, 0.84, 65 + energy) }
        if verse && bar % 4 == 3 { play(.pizzicato, chord.low, start + 3.5, 0.29, 66) }
        if refrain {
            play(.strings, chord.high, start + 0.025, 3.53, 67)
            play(.strings, chord.middle, start + 0.040, 3.49, 59)
            play(.piano, chord.middle, start + 1.5, 0.72, 64)
            play(.piano, chord.high, start + 3, 0.65, 60)
        } else if (16..<40).contains(bar) || (60..<80).contains(bar) {
            play(.pizzicato, chord.high, start + 1.5, 0.30, 61)
        }
        // Percussion enters in layers. Leave the bridge open, then rebuild.
        if bar >= 4 && (!breakdown || bar >= 100) {
            play(.drums, 36, start, 0.18, 84 + energy)
            if bar >= 8 { play(.drums, 36, start + 2, 0.18, 72 + energy) }
            if verse && bar >= 16 {
                for beat in [1.0, 3.0] { play(.drums, refrain ? 38 : 37, start + beat + 0.013, 0.15, refrain ? 77 : 62) }
                for eighth in 0..<8 {
                    if !refrain && eighth.isMultiple(of: 2) { continue }
                    play(.drums, 42, start + Double(eighth) * 0.5, 0.13, eighth.isMultiple(of: 2) ? 47 : 39)
                }
            }
            if [39, 79, 111].contains(bar) {
                play(.drums, 45, start + 3.5, 0.15, 75)
                play(.drums, 43, start + 3.75, 0.16, 84)
            }
            if [40, 80, 112].contains(bar) { play(.drums, 49, start, 1.5, 60) }
        }
    }
    return notes
}

struct Event {
    let sample: Int, voice: Voice, note: UInt8, velocity: UInt8
}

let frontend = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let scoreURL = frontend.appendingPathComponent("public/songs/arrangements/viva_la_vida.json")
let score = try JSONDecoder().decode(Score.self, from: Data(contentsOf: scoreURL))
let attacks = arrange(score)
let lastBeat = score.notes.map { $0.beat + $0.duration_beats }.max()!
precondition(lastBeat == 511.5)
let sampleRate = 32_000.0
let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 2)!
let output = frontend.appendingPathComponent("public/songs/backing", isDirectory: true)
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
let scratch = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
try FileManager.default.createDirectory(at: scratch, withIntermediateDirectories: true)
defer { try? FileManager.default.removeItem(at: scratch) }

func render(_ tempo: Double, file: String) throws {
    let framesPerBeat = 60 / tempo * sampleRate
    let total = Int((lastBeat * framesPerBeat).rounded())
    let events = attacks.flatMap { attack -> [Event] in
        let start = Int((attack.beat * framesPerBeat).rounded())
        let end = Int(((attack.beat + attack.length) * framesPerBeat).rounded())
        return [Event(sample: start, voice: attack.voice, note: attack.note, velocity: attack.velocity),
                Event(sample: end, voice: attack.voice, note: attack.note, velocity: 0)]
    }.sorted { $0.sample == $1.sample ? $0.velocity < $1.velocity : $0.sample < $1.sample }
    let engine = AVAudioEngine()
    let room = AVAudioUnitReverb()
    engine.attach(room)
    room.loadFactoryPreset(.mediumHall)
    room.wetDryMix = 12
    let stringBus = AVAudioMixerNode()
    engine.attach(stringBus)
    engine.connect(stringBus, to: room, format: format)
    engine.connect(room, to: engine.mainMixerNode, format: format)
    let bank = URL(fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls")
    var samplers: [Voice: AVAudioUnitSampler] = [:]
    for voice in Voice.allCases {
        let sampler = AVAudioUnitSampler()
        engine.attach(sampler)
        let dry = voice == .bass || voice == .drums
        engine.connect(sampler, to: dry ? engine.mainMixerNode : stringBus, format: format)
        try sampler.loadSoundBankInstrument(at: bank, program: voice.patch.program, bankMSB: voice == .drums ? 120 : 121, bankLSB: 0)
        sampler.volume = voice.patch.volume
        sampler.pan = voice.patch.pan
        samplers[voice] = sampler
    }
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    try engine.start()
    defer { engine.stop() }
    let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4096)!
    let intermediate = scratch.appendingPathComponent(file + ".caf")
    var peak: Float = 0, sumSquares = 0.0
    do {
        let wave = try AVAudioFile(forWriting: intermediate, settings: format.settings)
        var sample = 0, index = 0
        while sample < total {
            while index < events.count && events[index].sample == sample {
                let event = events[index]
                let sampler = samplers[event.voice]!
                if event.velocity == 0 {
                    sampler.stopNote(event.note, onChannel: 0)
                } else {
                    sampler.startNote(event.note, withVelocity: event.velocity, onChannel: 0)
                }
                index += 1
            }
            let next = index < events.count ? events[index].sample : total
            let frames = min(4096, min(next, total) - sample)
            let status = try engine.renderOffline(AVAudioFrameCount(frames), to: buffer)
            guard status == .success else { throw NSError(domain: "Offline sampler", code: Int(status.rawValue)) }
            for channel in 0..<2 {
                let data = buffer.floatChannelData![channel]
                for i in 0..<frames {
                    let fade = min(1, Float(total - sample - i - 1) / Float(sampleRate * 0.10))
                    data[i] *= fade
                    peak = max(peak, abs(data[i]))
                    sumSquares += Double(data[i] * data[i])
                }
            }
            try wave.write(from: buffer)
            sample += frames
        }
    }
    let rms = sqrt(sumSquares / Double(2 * total))
    precondition(rms > 0.001 && peak.isFinite)
    let gain = min(0.86 / peak, Float(0.126 / rms))
    let input = try AVAudioFile(forReading: intermediate)
    let outputFile = output.appendingPathComponent(file + ".m4a")
    let settings: [String: Any] = [AVFormatIDKey: kAudioFormatMPEG4AAC,
        AVSampleRateKey: sampleRate, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 80000]
    do {
        let encoded = try AVAudioFile(forWriting: outputFile, settings: settings)
        while input.framePosition < input.length {
            try input.read(into: buffer, frameCount: min(4096, AVAudioFrameCount(input.length - input.framePosition)))
            for channel in 0..<2 {
                let data = buffer.floatChannelData![channel]
                for i in 0..<Int(buffer.frameLength) { data[i] *= gain }
            }
            try encoded.write(from: buffer)
        }
    }
    print("\(file) — \(Double(total) / sampleRate)s, peak \(20*log10(peak*gain)) dBFS, RMS \(20*log10(rms*Double(gain))) dBFS")
}
try render(110, file: "viva_la_vida")
try render(88, file: "viva_la_vida_slower")
