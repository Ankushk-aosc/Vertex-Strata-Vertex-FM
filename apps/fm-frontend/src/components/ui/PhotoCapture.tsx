import React, { useRef, useState } from 'react';
import { Camera, MapPin, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils';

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
    <div className={cn('bg-white border border-[#E5EEF5] rounded-xl p-4 space-y-3 shadow-[0_2px_8px_rgba(8,41,74,0.04)] font-sans', className)}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-[#102747]">{label}</span>
        <div className="flex items-center gap-1 text-[11px] text-[#71849A]">
          <MapPin className="w-3.5 h-3.5 text-[#00B5A4]" />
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
        <div className="relative rounded-lg overflow-hidden border border-[#CBDDF2] bg-[#08294A]">
          <img src={photo.dataUrl} alt="Evidence" className="w-full h-48 object-cover opacity-90" />
          <div className="absolute bottom-2 left-2 right-2 bg-[#08294A]/90 backdrop-blur-sm px-2.5 py-1 rounded text-[10px] text-white flex justify-between items-center font-mono">
            <span>GPS: {gps}</span>
            <span>{photo.sizeKB} KB</span>
          </div>
          <button
            type="button"
            aria-label="Retake photo"
            onClick={() => setPhoto(null)}
            className="absolute top-2 right-2 bg-[#08294A]/80 text-white p-1 rounded hover:bg-[#08294A] transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isCapturing}
          className="w-full py-8 border-2 border-dashed border-[#00B5A4]/40 bg-[#E6F8F6]/40 hover:bg-[#E6F8F6]/80 rounded-xl flex flex-col items-center justify-center gap-2 transition cursor-pointer"
        >
          <Camera className="w-8 h-8 text-[#00B5A4]" />
          <span className="text-xs font-bold text-[#008F87]">
            {isCapturing ? 'Reading photo & location...' : 'Tap to take a photo & stamp location'}
          </span>
        </button>
      )}
    </div>
  );
};
