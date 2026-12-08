import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Seg } from './ui';
import { Icon } from './Icon';

type Mode = 'kamera' | 'usb';

interface BarcodeDetectorLike {
  detect(src: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type BDCtor = { new (o: { formats: string[] }): BarcodeDetectorLike; getSupportedFormats?: () => Promise<string[]> };

/** Bunyi beep singkat (berhasil) atau rendah (gagal) */
export function beep(ok = true) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = ok ? 1250 : 320;
    g.gain.value = 0.12;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + (ok ? 0.12 : 0.3));
    o.onended = () => void ctx.close();
    if (navigator.vibrate) navigator.vibrate(ok ? 60 : [80, 60, 80]);
  } catch {
    /* abaikan */
  }
}

let seq = 0;

/** Pemindai QR kamera: memakai BarcodeDetector bawaan bila ada, jika tidak memakai html5-qrcode. */
export function CameraScanner({ onResult, paused }: { onResult: (text: string) => void; paused?: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [engine, setEngine] = useState<'native' | 'lib' | null>(null);
  const [elId] = useState(() => 'qr-reader-' + ++seq);
  const cbRef = useRef(onResult);
  cbRef.current = onResult;
  const pausedRef = useRef(!!paused);
  pausedRef.current = !!paused;
  const lastRef = useRef<{ t: string; at: number }>({ t: '', at: 0 });

  useEffect(() => {
    let stop = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    let lib: { stop(): Promise<void>; clear(): void; isScanning: boolean } | null = null;

    const emit = (text: string) => {
      if (pausedRef.current) return;
      const now = Date.now();
      if (text === lastRef.current.t && now - lastRef.current.at < 2500) return;
      lastRef.current = { t: text, at: now };
      cbRef.current(text);
    };

    const startLib = async () => {
      setEngine('lib');
      const mod = await import('html5-qrcode');
      if (stop) return;
      const h = new mod.Html5Qrcode(elId);
      lib = h;
      await h.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, (t: string) => emit(t), () => undefined);
      if (stop) {
        await h.stop().catch(() => undefined);
      }
    };

    const startNative = async (BD: BDCtor) => {
      setEngine('native');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      if (stop) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const v = videoRef.current;
      if (!v) return;
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      const det = new BD({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13'] });
      const loop = async () => {
        if (stop) return;
        try {
          if (v.readyState >= 2) {
            const r = await det.detect(v);
            if (r.length && r[0].rawValue) emit(r[0].rawValue);
          }
        } catch {
          /* bingkai dilewati */
        }
        timer = window.setTimeout(loop, 220);
      };
      loop();
    };

    (async () => {
      try {
        if (!window.isSecureContext) throw new Error('Kamera hanya bisa dipakai di alamat HTTPS (atau localhost).');
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Browser tidak mendukung akses kamera.');
        const BD = (window as unknown as { BarcodeDetector?: BDCtor }).BarcodeDetector;
        let nativeOk = false;
        if (BD) {
          try {
            const f = BD.getSupportedFormats ? await BD.getSupportedFormats() : ['qr_code'];
            nativeOk = f.includes('qr_code');
          } catch {
            nativeOk = false;
          }
        }
        if (nativeOk && BD) await startNative(BD);
        else await startLib();
      } catch (e) {
        const m = e instanceof Error ? e.message : String(e);
        if (/NotAllowed|Permission/i.test(m)) setErr('Izin kamera ditolak. Izinkan akses kamera di pengaturan browser, atau gunakan mode Scanner USB.');
        else if (/NotFound|Requested device not found|no camera/i.test(m)) setErr('Kamera tidak ditemukan. Gunakan mode Scanner USB / ketik nomor rekening.');
        else setErr(m);
      }
    })();

    return () => {
      stop = true;
      window.clearTimeout(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (lib && lib.isScanning) {
        const l = lib;
        l.stop().then(() => l.clear()).catch(() => undefined);
      }
    };
  }, [elId]);

  if (err) return <Alert tone="warn">{err}</Alert>;
  return (
    <div className="scan-box" id="scan-box">
      {engine === 'native' ? <video ref={videoRef} muted playsInline /> : null}
      <div id={elId} style={{ width: '100%', height: '100%' }} />
      {engine === 'native' ? <div className="scan-frame" /> : null}
      {paused ? (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(15,23,42,.55)', color: '#fff', fontWeight: 700 }}>Dijeda</div>
      ) : null}
    </div>
  );
}

/** Input untuk scanner barcode USB (bekerja seperti keyboard + Enter) atau ketik manual */
export function UsbScanner({ onResult, autoFocus = true }: { onResult: (text: string) => void; autoFocus?: boolean }) {
  const [val, setVal] = useState('');
  return (
    <div className="stack">
      <div className="row nowrap-row">
        <div className="grow">
          <Input
            value={val}
            onChange={setVal}
            autoFocus={autoFocus}
            placeholder="Scan QR / ketik no. rekening atau NIS, lalu Enter"
            className="input-lg"
            id="usb-scan"
            onEnter={() => {
              const v = val.trim();
              if (v) onResult(v);
              setVal('');
            }}
          />
        </div>
        <Button icon="search" onClick={() => { const v = val.trim(); if (v) onResult(v); setVal(''); }}>Cari</Button>
      </div>
      <div className="xs muted row nowrap-row" style={{ gap: 6 }}><Icon name="keyboard" size={14} /><span>Scanner USB/Bluetooth terbaca sebagai ketikan + <span className="kbd">Enter</span>. Pastikan kolom ini aktif (kursor berkedip).</span></div>
    </div>
  );
}

export function ScanInput({ onResult, paused, defaultMode }: { onResult: (text: string) => void; paused?: boolean; defaultMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(() => {
    try {
      return (localStorage.getItem('mb-scan-mode') as Mode) || defaultMode || 'kamera';
    } catch {
      return defaultMode || 'kamera';
    }
  });
  const ganti = (m: Mode) => {
    setMode(m);
    try {
      localStorage.setItem('mb-scan-mode', m);
    } catch {
      /* abaikan */
    }
  };
  return (
    <div className="stack">
      <Seg value={mode} onChange={ganti} items={[{ value: 'kamera', label: <span className="row" style={{ gap: 6 }}><Icon name="camera" size={15} /> Kamera</span> }, { value: 'usb', label: <span className="row" style={{ gap: 6 }}><Icon name="keyboard" size={15} /> Scanner USB / Ketik</span> }]} />
      {mode === 'kamera' ? <CameraScanner onResult={onResult} paused={paused} /> : <UsbScanner onResult={onResult} />}
    </div>
  );
}
