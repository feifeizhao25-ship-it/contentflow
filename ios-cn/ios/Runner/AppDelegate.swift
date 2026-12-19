import AVFoundation
import Flutter
import Speech
import UIKit

/// On-device speech for 分发侠. The mic and the speaker stay on the phone;
/// nothing is sent to a speech vendor from this app.
@main
@objc class AppDelegate: FlutterAppDelegate, FlutterStreamHandler, AVSpeechSynthesizerDelegate, FlutterImplicitEngineDelegate {
  private var sink: FlutterEventSink?
  private var pending: [[String: String?]] = []
  private let audioEngine = AVAudioEngine()
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private let synthesizer = AVSpeechSynthesizer()
  private var recognizer: SFSpeechRecognizer?
  private var tapInstalled = false
  private var pluginsRegistered = false
  private var voiceAttached = false

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    // Do not register plugins here. On iOS 27 UIScene, registering against
    // this AppDelegate and then again in didInitializeImplicitFlutterEngine
    // throws NSInternalInconsistencyException: Duplicate plugin key.
    let ok = super.application(application, didFinishLaunchingWithOptions: launchOptions)
    // iOS 15–26: if the implicit-engine callback never ran, register once
    // against the visible Flutter controller and attach the voice channels.
    if !pluginsRegistered {
      registerPluginsFromVisibleController()
    }
    if !voiceAttached {
      attachVoiceFromVisibleController()
    }
    return ok
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    if !pluginsRegistered {
      GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
      pluginsRegistered = true
    }
    attachVoice(messenger: engineBridge.applicationRegistrar.messenger())
  }

  private func visibleFlutterController() -> FlutterViewController? {
    window?.rootViewController as? FlutterViewController
      ?? (UIApplication.shared.connectedScenes.first as? UIWindowScene)?.windows.first?.rootViewController as? FlutterViewController
  }

  private func registerPluginsFromVisibleController() {
    guard let controller = visibleFlutterController() else { return }
    GeneratedPluginRegistrant.register(with: controller)
    pluginsRegistered = true
  }

  private func attachVoiceFromVisibleController() {
    guard let controller = visibleFlutterController() else { return }
    attachVoice(messenger: controller.binaryMessenger)
  }

  private func attachVoice(messenger: FlutterBinaryMessenger) {
    if voiceAttached { return }
    voiceAttached = true
    FlutterEventChannel(name: "contentflow/voice/events", binaryMessenger: messenger).setStreamHandler(self)
    FlutterMethodChannel(name: "contentflow/voice", binaryMessenger: messenger).setMethodCallHandler { [weak self] call, result in
      guard let self else { return }
      let args = call.arguments as? [String: Any] ?? [:]
      switch call.method {
      case "listenStart":
        let locale = args["locale"] as? String ?? "zh-CN"
        self.ensurePermissions { granted in
          if !granted {
            result(FlutterError(code: "permission", message: "microphone", details: nil))
            return
          }
          do {
            try self.startRecording(locale: locale)
            result(nil)
          } catch {
            result(FlutterError(code: "unavailable", message: "speech", details: nil))
          }
        }
      case "listenStop":
        self.stopRecording(emitEnd: true)
        result(nil)
      case "speak":
        let text = args["text"] as? String ?? ""
        let locale = args["locale"] as? String ?? "zh-CN"
        self.stopRecording(emitEnd: false)
        self.speak(text: text, locale: locale)
        result(nil)
      case "speakStop":
        self.synthesizer.stopSpeaking(at: .immediate)
        self.emit(type: "speak-done", text: nil)
        result(nil)
      default:
        result(FlutterMethodNotImplemented)
      }
    }
  }

  func onListen(withArguments arguments: Any?, eventSink events: @escaping FlutterEventSink) -> FlutterError? {
    sink = events
    for event in pending { events(event) }
    pending.removeAll()
    return nil
  }

  func onCancel(withArguments arguments: Any?) -> FlutterError? {
    sink = nil
    return nil
  }

  private func emit(type: String, text: String?) {
    let event: [String: String?] = ["type": type, "text": text]
    DispatchQueue.main.async {
      if let sink = self.sink {
        sink(event)
      } else {
        self.pending.append(event)
      }
    }
  }

  private func ensurePermissions(_ done: @escaping (Bool) -> Void) {
    SFSpeechRecognizer.requestAuthorization { status in
      guard status == .authorized else {
        DispatchQueue.main.async { done(false) }
        return
      }
      AVAudioSession.sharedInstance().requestRecordPermission { granted in
        DispatchQueue.main.async { done(granted) }
      }
    }
  }

  private func startRecording(locale: String) throws {
    stopRecording(emitEnd: false)
    synthesizer.stopSpeaking(at: .immediate)
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker])
    try session.setActive(true, options: .notifyOthersOnDeactivation)
    let recognition = SFSpeechAudioBufferRecognitionRequest()
    recognition.shouldReportPartialResults = true
    request = recognition
    let speech = SFSpeechRecognizer(locale: Locale(identifier: locale))
    guard let speech, speech.isAvailable else {
      throw NSError(domain: "contentflow.voice", code: 1)
    }
    recognizer = speech
    task = speech.recognitionTask(with: recognition) { [weak self] result, error in
      guard let self else { return }
      if let result {
        let text = result.bestTranscription.formattedString
        if result.isFinal {
          self.emit(type: "final", text: text)
          self.stopRecording(emitEnd: false)
        } else {
          self.emit(type: "partial", text: text)
        }
      }
      if error != nil {
        self.emit(type: "error", text: "recognizer")
        self.stopRecording(emitEnd: false)
      }
    }
    let input = audioEngine.inputNode
    let format = input.outputFormat(forBus: 0)
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
      recognition.append(buffer)
    }
    tapInstalled = true
    audioEngine.prepare()
    try audioEngine.start()
    emit(type: "listening", text: nil)
  }

  private func stopRecording(emitEnd: Bool) {
    if audioEngine.isRunning {
      audioEngine.stop()
    }
    if tapInstalled {
      audioEngine.inputNode.removeTap(onBus: 0)
      tapInstalled = false
    }
    request?.endAudio()
    request = nil
    task?.cancel()
    task = nil
    if emitEnd { emit(type: "listen-end", text: nil) }
  }

  private func speak(text: String, locale: String) {
    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty { return }
    synthesizer.stopSpeaking(at: .immediate)
    synthesizer.delegate = self
    guard let voice = AVSpeechSynthesisVoice(language: locale) else {
      emit(type: "error", text: "no-chinese-voice")
      return
    }
    // AVSpeechSynthesizer.speak(_:) returns Void and cannot report a failure,
    // so it must not be used as a condition (that broke the iOS build).
    // Playback failures surface through the delegate (didCancel -> speak-done).
    var start = trimmed.startIndex
    var queued = 0
    while start < trimmed.endIndex {
      let end = trimmed.index(start, offsetBy: 3000, limitedBy: trimmed.endIndex) ?? trimmed.endIndex
      let utterance = AVSpeechUtterance(string: String(trimmed[start..<end]))
      utterance.voice = voice
      synthesizer.speak(utterance)
      queued += 1
      start = end
    }
    if queued == 0 {
      emit(type: "error", text: "speak-failed")
      return
    }
    emit(type: "speak-start", text: nil)
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    if !synthesizer.isSpeaking { emit(type: "speak-done", text: nil) }
  }

  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
    emit(type: "speak-done", text: nil)
  }
}
