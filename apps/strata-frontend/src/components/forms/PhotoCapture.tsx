import React, { useRef, useState } from 'react';
import { Camera, MapPin, RefreshCw } from 'lucide-react';
import { cn } from '../../utils/utils';

interface PhotoCaptureProps {
  onPhotoCaptured?: (photo: { dataUrl: string; sizeKB: number; gpsCoords: string; timestamp: string }) => void;
  label?: string;
  className?: string;
}

export const PhotoCapture: React.FC<PhotoCaptureProps> = ({
  onPhotoCaptured,
  label = 'Capture Inspection Evidence Photo',
  className,
}) => {
  const [photo, setPhoto] = useState<{ dataUrl: string; sizeKB: number } | null>(null);
  const [gps, setGps] = useState<string>('Location not captured');
  const [isCapturing, setIsCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  /** The device's real position, or a plain note when it is unavailable or refused. Never a made-up location. */
  const readPosition = () =>
    new Promise<string>((resolve) => {
      if (!navigator.geolocation) return resolve('Location unavailable');
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(`${pos.coords.latitude.toFixed(4)}°, ${pos.coords.longitude.toFixed(4)}° (±${Math.round(pos.coords.accuracy)}m)`),
        () => resolve('Location unavailable'),
        { timeout: 10_000 },
      );
    });

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setIsCapturing(true);
    try {
      const [dataUrl, coords] = await Promise.all([
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        }),
        readPosition(),
      ]);
      const sizeKB = Math.round(file.size / 1024);
      setPhoto({ dataUrl, sizeKB });
      setGps(coords);
      onPhotoCaptured?.({ dataUrl, sizeKB, gpsCoords: coords, timestamp: new Date().toISOString() });
    } catch {
      setError('Could not read the photo. Try again.');
    } finally {
      setIsCapturing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className={cn('bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3', className)}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{label}</span>
        <div className="flex items-center gap-1 text-[11px] text-slate-500">
          <MapPin className="w-3 h-3 text-emerald-500" />
          <span className="font-mono">{gps}</span>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label={label}
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
      {error && (
        <div className="text-[11px] text-rose-600" role="alert">
          {error}
        </div>
      )}

      {photo ? (
        <div className="relative rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900">
          <img src={photo.dataUrl} alt="Evidence" className="w-full h-48 object-cover opacity-90" />
          <div className="absolute bottom-2 left-2 right-2 bg-slate-900/80 backdrop-blur-sm px-2.5 py-1 rounded text-[10px] text-white flex justify-between items-center font-mono">
            <span>GPS: {gps}</span>
            <span>{photo.sizeKB} KB</span>
          </div>
          <button
            type="button"
            aria-label="Retake photo"
            onClick={() => setPhoto(null)}
            className="absolute top-2 right-2 bg-slate-900/70 text-white p-1 rounded hover:bg-slate-900"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isCapturing}
          className="w-full py-8 border-2 border-dashed border-sky-400/50 bg-sky-50/50 dark:bg-sky-950/20 rounded-md flex flex-col items-center justify-center gap-2 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition"
        >
          <Camera className="w-8 h-8 text-sky-600 dark:text-sky-400" />
          <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">
            {isCapturing ? 'Reading photo & location...' : 'Tap to take a photo & stamp location'}
          </span>
        </button>
      )}
    </div>
  );
};
