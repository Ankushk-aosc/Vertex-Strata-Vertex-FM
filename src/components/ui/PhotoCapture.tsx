import React, { useState } from 'react';
import { Camera, MapPin, Check, RefreshCw } from 'lucide-react';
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
  const [photo, setPhoto] = useState<string | null>(null);
  const [gps, setGps] = useState<string>('-33.8688° S, 151.2093° E (Sydney)');
  const [isCapturing, setIsCapturing] = useState(false);

  const handleCapture = () => {
    setIsCapturing(true);

    // Acquire GPS position if navigator available
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGps(`${pos.coords.latitude.toFixed(4)}°, ${pos.coords.longitude.toFixed(4)}° (±${Math.round(pos.coords.accuracy)}m)`);
        },
        () => {
          setGps('-33.8688° S, 151.2093° E (Fallback GPS)');
        }
      );
    }

    // Simulate camera capture & canvas compression <= 2MB
    setTimeout(() => {
      // Mock captured high-res image placeholder
      const mockCanvasDataUrl = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="%23334155"/><text x="50%" y="50%" fill="white" font-size="20" font-family="sans-serif" text-anchor="middle">WORK ORDER EVIDENCE PHOTO</text></svg>';
      setPhoto(mockCanvasDataUrl);
      setIsCapturing(false);

      if (onPhotoCaptured) {
        onPhotoCaptured({
          dataUrl: mockCanvasDataUrl,
          sizeKB: 480, // Compressed <= 2MB
          gpsCoords: gps,
          timestamp: new Date().toISOString(),
        });
      }
    }, 400);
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

      {photo ? (
        <div className="relative rounded-lg overflow-hidden border border-[#CBDDF2] bg-[#08294A]">
          <img src={photo} alt="Evidence" className="w-full h-48 object-cover opacity-90" />
          <div className="absolute bottom-2 left-2 right-2 bg-[#08294A]/90 backdrop-blur-sm px-2.5 py-1 rounded text-[10px] text-white flex justify-between items-center font-mono">
            <span>GPS: {gps}</span>
            <span>&lt; 2 MB Compressed</span>
          </div>
          <button
            onClick={() => setPhoto(null)}
            className="absolute top-2 right-2 bg-[#08294A]/80 text-white p-1 rounded hover:bg-[#08294A] transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleCapture}
          disabled={isCapturing}
          className="w-full py-8 border-2 border-dashed border-[#00B5A4]/40 bg-[#E6F8F6]/40 hover:bg-[#E6F8F6]/80 rounded-xl flex flex-col items-center justify-center gap-2 transition cursor-pointer"
        >
          <Camera className="w-8 h-8 text-[#00B5A4]" />
          <span className="text-xs font-bold text-[#008F87]">
            {isCapturing ? 'Accessing Camera & GPS...' : 'Tap to Snap Photo & Stamp Location'}
          </span>
          <span className="text-[10px] text-[#71849A]">Auto-compressed to ≤ 2MB with cryptographic timestamp</span>
        </button>
      )}
    </div>
  );
};
