// Stream one local recording at a time. Construction is deliberately silent:
// neither the opening overview nor a shared URL is a playback gesture.
export const winterAlbum = [
  {
    title: 'burrardBells',
    url: '/audio/winter/Burrard-Bells.mp3',
    duration: 108,
  },
  {
    title: 'waterStreetNoel',
    url: '/audio/winter/Water-Street-Noel.mp3',
    duration: 112,
  },
] as const;
type PlayerState = {
  track: number;
  seconds: number;
  volume: number;
  requested: boolean;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
};
export class HolidayMusic {
  private audio?: HTMLAudioElement;
  private context?: AudioContext;
  private gain?: GainNode;
  private active = true;
  private disposed = false;
  private revision = 0;
  private source = -1;
  private listeners = new Set<() => void>();
  private state: PlayerState = {
    track: 0,
    seconds: 0,
    volume: 0.35,
    requested: false,
    status: 'idle',
  };
  constructor(
    private createAudio: () => HTMLAudioElement = () => new Audio(),
  ) {}
  snapshot = () => this.state;
  subscribe = (callback: () => void) => {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  };
  private patch(changes: Partial<PlayerState>) {
    this.state = { ...this.state, ...changes };
    for (const callback of this.listeners) callback();
  }
  private fail(revision: number) {
    if (this.disposed || revision !== this.revision) return;
    this.revision++;
    this.source = -1;
    this.audio?.pause();
    this.patch({ requested: false, status: 'error' });
  }
  private create() {
    const audio = this.createAudio();
    audio.preload = 'none';
    // Detect fixed volume even if the slider is at its upper limit.
    const probe = this.state.volume === 1 ? 0.99 : this.state.volume;
    audio.volume = probe;
    // Some mobile browsers leave HTML media at system volume. In that
    // case route the existing stream through a gain control on first Play.
    if (Math.abs(audio.volume - probe) > 0.001 && globalThis.AudioContext) {
      const ctx = new AudioContext();
      this.context = ctx;
      this.gain = ctx.createGain();
      this.gain.gain.value = this.state.volume;
      ctx
        .createMediaElementSource(audio)
        .connect(this.gain)
        .connect(ctx.destination);
    }
    if (!this.gain) audio.volume = this.state.volume;
    audio.ontimeupdate = () => {
      if (this.source !== this.state.track) return;
      const seconds = Math.floor(audio.currentTime);
      if (
        !this.disposed &&
        Number.isFinite(seconds) &&
        seconds !== this.state.seconds
      )
        this.patch({ seconds });
    };
    audio.onended = () => {
      if (!this.disposed && audio.ended && this.state.requested && this.active)
        this.next();
    };
    audio.onpause = () => {
      if (
        !this.disposed &&
        this.active &&
        this.state.status === 'playing' &&
        audio.paused &&
        !audio.ended
      )
        this.pause();
    };
    audio.onerror = () => {
      if (audio.error && this.state.requested) this.fail(this.revision);
    };
    return audio;
  }
  async play() {
    if (this.disposed || !this.active) return;
    const revision = ++this.revision;
    this.patch({ requested: true, status: 'loading' });
    try {
      const audio = (this.audio ??= this.create());
      if (this.source !== this.state.track) {
        audio.src = winterAlbum[this.state.track].url;
        this.source = this.state.track;
      }
      // Both calls must run on the same click, before yielding to the browser.
      const resume = this.context?.resume();
      await Promise.all([audio.play(), resume]);
      if (revision === this.revision && !this.disposed)
        this.patch({ status: 'playing' });
    } catch {
      this.fail(revision);
    }
  }
  pause() {
    if (this.disposed) return;
    this.revision++;
    this.patch({ requested: false, status: 'paused' });
    this.audio?.pause();
  }
  next() {
    if (this.disposed) return;
    this.revision++;
    this.source = -1;
    this.patch({
      track: (this.state.track + 1) % winterAlbum.length,
      seconds: 0,
      status: 'idle',
    });
    if (this.state.requested && this.active) void this.play();
    else this.audio?.pause();
  }
  setVolume(volume: number) {
    if (this.disposed || !Number.isFinite(volume)) return;
    volume = Math.min(1, Math.max(0, volume));
    if (this.gain && this.context)
      this.gain.gain.setTargetAtTime(volume, this.context.currentTime, 0.015);
    else if (this.audio) this.audio.volume = volume;
    this.patch({ volume });
  }
  setPageActive(active: boolean) {
    if (this.disposed || active === this.active) return;
    this.active = active;
    if (!active) {
      this.revision++;
      if (this.state.requested) this.patch({ status: 'paused' });
      this.audio?.pause();
      void this.context?.suspend().catch(() => {});
    } else if (this.state.requested) void this.play();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.revision++;
    this.listeners.clear();
    if (this.audio) {
      this.audio.onended =
        this.audio.ontimeupdate =
        this.audio.onerror =
        this.audio.onpause =
          null;
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.gain?.disconnect();
    void this.context?.close().catch(() => {});
  }
}
