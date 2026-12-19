import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import VoiceDialogue from "@/pages/VoiceDialogue";

vi.mock("@/lib/i18n", () => ({ useLanguage: () => ({ t: (text: string) => text, language: "ru" }) }));
vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: true,
  SUPABASE_CONFIG_ERROR: "",
  getSupabaseFunctionUrl: (name: string) => "https://stub.supabase.test/functions/v1/" + name,
  getSupabaseAuthHeaders: () => ({ Authorization: "Bearer test-public-key" }),
}));
vi.mock("@/components/MiriamAvatar3D", () => ({ MiriamAvatar3D: () => <div data-testid="avatar" /> }));
vi.mock("@/components/MicDiagnostics", () => ({ MicDiagnostics: () => null }));
vi.mock("@/components/SpeechRateSelector", () => ({ SpeechRateSelector: () => null }));
vi.mock("@/hooks/useSpeechRate", () => ({ getSpeechRate: () => 1 }));
vi.mock("@/lib/miriamProgress", () => ({ saveAttempt: vi.fn() }));

type SocketListener = ((event: any) => void) | null;
class FakeSocket {
  static OPEN = 1;
  static sockets: FakeSocket[] = [];
  readyState = 0;
  onopen: SocketListener = null;
  onclose: SocketListener = null;
  onmessage: SocketListener = null;
  onerror: SocketListener = null;
  sent: any[] = [];
  constructor(public url: string) { FakeSocket.sockets.push(this); }
  send(message: string) { this.sent.push(JSON.parse(message)); }
  open() { this.readyState = FakeSocket.OPEN; this.onopen?.({}); }
  emit(message: any) { this.onmessage?.({ data: JSON.stringify(message) }); }
  close(code = 1000) {
    this.readyState = 3;
    this.onclose?.({ code, reason: "" });
  }
}

class FakeWorklet {
  static latest: FakeWorklet;
  port = { onmessage: null as ((event: any) => void) | null };
  constructor() { FakeWorklet.latest = this; }
  connect() {}
  disconnect() {}
}

const soundNode = () => ({ connect() {}, disconnect() {} });
class FakeAudioContext {
  sampleRate = 48000;
  state = "running";
  destination = {};
  audioWorklet = { addModule: async () => {} };
  resume = async () => {};
  close = async () => {};
  createMediaStreamSource() { return soundNode(); }
  createGain() { return { ...soundNode(), gain: { value: 0 } }; }
  createAnalyser() {
    return {
      ...soundNode(),
      fftSize: 2048,
      smoothingTimeConstant: 0,
      getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0),
    };
  }
  createBuffer(_channels: number, size: number) {
    const data = new Float32Array(size);
    return { getChannelData: () => data };
  }
  createBufferSource() {
    return {
      ...soundNode(),
      playbackRate: { value: 1 },
      buffer: null,
      onended: null as (() => void) | null,
      start() {}, // Leave Rachel speaking until an explicit server event.
      stop() {},
    };
  }
}

async function startMockCall() {
  render(
    <MemoryRouter initialEntries={[{ pathname: "/voice-dialogue", state: { level: "beginner" } }]}>
      <VoiceDialogue />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Позвонить Ракель" }));
  await waitFor(() => expect(FakeSocket.sockets).toHaveLength(1));
  const socket = FakeSocket.sockets[0];
  await act(async () => {
    socket.open();
    socket.emit({ setupComplete: {} });
  });
  return socket;
}

describe("Rachel Live voice regression", () => {
  beforeEach(() => {
    FakeSocket.sockets = [];
    // JSDOM does not implement scrolling; production browsers do.
    Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("AudioWorkletNode", FakeWorklet);
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
          getAudioTracks: () => [{ enabled: true }],
        }),
      },
    });
    // Intentionally never return from translation. Hebrew must not wait for it.
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("gemini-voice-config")) {
        return { ok: true, json: async () => ({ apiKey: "mock-only" }) };
      }
      return new Promise(() => {});
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("continues sending student PCM while Rachel is speaking", async () => {
    const socket = await startMockCall();
    await act(async () => {
      socket.emit({
        serverContent: { modelTurn: { parts: [{ inlineData: { data: btoa(String.fromCharCode(0, 0, 0, 0)) } }] } },
      });
    });
    const before = socket.sent.filter(entry => entry.realtimeInput?.audio).length;
    act(() => {
      FakeWorklet.latest.port.onmessage?.({ data: { pcm: new Float32Array(2048) } });
    });
    expect(socket.sent.filter(entry => entry.realtimeInput?.audio)).toHaveLength(before + 1);
    const setup = socket.sent.find(entry => entry.setup);
    expect(setup.setup.realtimeInputConfig.activityHandling).toBe("START_OF_ACTIVITY_INTERRUPTS");
  });

  it("shows student Hebrew promptly without waiting for Rachel or translation", async () => {
    const socket = await startMockCall();
    await act(async () => {
      socket.emit({ serverContent: { inputTranscription: { text: "אני לומד עברית" } } });
    });
    expect(screen.getByText("אני לומד עברית")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("אני לומד עברית")).toBeInTheDocument(), { timeout: 1800 });
    // Do not wait for a model turnComplete: Gemini input text is independently committed.
    await new Promise(resolve => setTimeout(resolve, 1000));
    expect(screen.getByText("אני לומד עברית")).toBeInTheDocument();
    expect(screen.getByLabelText("История диалога").textContent).toContain("אני לומד עברית");
  });

  it("preserves ten spoken turns without losing identical practice answers", async () => {
    const socket = await startMockCall();
    for (let i = 0; i < 10; i++) {
      await act(async () => {
        socket.emit({ serverContent: { inputTranscription: { text: "שלום" } } });
        socket.emit({ serverContent: { outputTranscription: { text: "טוב מאוד " + i }, turnComplete: true } });
      });
    }
    expect(screen.getAllByText("שלום")).toHaveLength(10);
    expect(screen.getByLabelText("История диалога").textContent).toContain("טוב מאוד 9");
  });

  it("keeps already heard words after an unexpected socket close", async () => {
    const socket = await startMockCall();
    await act(async () => {
      socket.emit({ serverContent: { inputTranscription: { text: "מה שלומך" } } });
      socket.close(1008);
    });
    expect(screen.getByText("מה שלומך")).toBeInTheDocument();
    expect(screen.getByRole("alert").textContent).toContain("1008");
  });

  it("limits reconnects to two even when each connection completes setup", async () => {
    let socket = await startMockCall();
    for (let retry = 1; retry <= 2; retry++) {
      act(() => socket.close(1006));
      await waitFor(() => expect(FakeSocket.sockets).toHaveLength(retry + 1), { timeout: 2200 });
      socket = FakeSocket.sockets[retry];
      await act(async () => { socket.open(); socket.emit({ setupComplete: {} }); });
    }
    act(() => socket.close(1006));
    expect(screen.getByRole("alert").textContent).toContain("1006");
    expect(screen.getByRole("button", { name: "Позвонить Ракель" })).toBeInTheDocument();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1000)); });
    expect(FakeSocket.sockets).toHaveLength(3);
  }, 10000);

  it("stops a late microphone permission result after the learner cancels", async () => {
    let resolveStream!: (stream: MediaStream) => void;
    const stop = vi.fn();
    const pending = new Promise<MediaStream>(resolve => { resolveStream = resolve; });
    const getUserMedia = vi.fn(() => pending);
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    render(<MemoryRouter initialEntries={[{ pathname: "/voice-dialogue", state: { level: "beginner" } }]}><VoiceDialogue /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Позвонить Ракель" }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "Отменить подключение" }));
    await act(async () => { resolveStream({ getTracks: () => [{ stop }] } as unknown as MediaStream); });
    expect(stop).toHaveBeenCalledOnce();
    expect(FakeSocket.sockets).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Позвонить Ракель" })).toBeInTheDocument();
  });

  it("does not reconnect after leaving the dialogue during retry delay", async () => {
    const socket = await startMockCall();
    act(() => socket.close(1006));
    cleanup();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1000)); });
    expect(FakeSocket.sockets).toHaveLength(1);
  });
  it("corrects recognition locally without replacing the original model turn", async () => {
    const socket = await startMockCall();
    await act(async () => {
      socket.emit({ serverContent: { inputTranscription: { text: "אני למוד" } } });
      socket.emit({ serverContent: { turnComplete: true } });
    });
    fireEvent.click(screen.getByRole("button", { name: "Исправить распознавание" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Исправить расшифровку" }), { target: { value: "אני לומד" } });
    const before = socket.sent.length;
    fireEvent.click(screen.getByRole("button", { name: "Сохранить текст" }));
    expect(screen.getByText("אני לומד")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Текст уточнён вами" })).toBeInTheDocument();
    expect(socket.sent.length).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Завершить разговор" }));
    expect(screen.getByRole("heading", { name: "Закрепить после разговора" })).toBeInTheDocument();
  });
  it("does not connect if microphone permission is denied", async () => {
    Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:vi.fn().mockRejectedValue({name:"NotAllowedError"})}});
    render(<MemoryRouter initialEntries={[{pathname:"/voice-dialogue",state:{level:"beginner"}}]}><VoiceDialogue/></MemoryRouter>);
    fireEvent.click(screen.getByRole("button",{name:"Позвонить Ракель"}));
    await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Доступ к микрофону запрещён"));
    expect(FakeSocket.sockets).toHaveLength(0);
    expect(screen.getByRole("button",{name:"Позвонить Ракель"})).toBeEnabled();
  });

  it("returns to a retryable state when the setup handshake never completes", async () => {
    vi.useFakeTimers();
    try {
      render(<MemoryRouter initialEntries={[{pathname:"/voice-dialogue",state:{level:"beginner"}}]}><VoiceDialogue/></MemoryRouter>);
      fireEvent.click(screen.getByRole("button",{name:"Позвонить Ракель"}));
      await act(async()=>{await vi.advanceTimersByTimeAsync(1);});
      expect(FakeSocket.sockets).toHaveLength(1);
      await act(async()=>{FakeSocket.sockets[0].open();await vi.advanceTimersByTimeAsync(30000);});
      expect(screen.getByRole("alert")).toHaveTextContent("Не удалось подключиться за 30 секунд");
      expect(screen.getByRole("button",{name:"Позвонить Ракель"})).toBeEnabled();
      expect(FakeSocket.sockets[0].readyState).toBe(3);
    } finally {vi.useRealTimers();}
  });
});
