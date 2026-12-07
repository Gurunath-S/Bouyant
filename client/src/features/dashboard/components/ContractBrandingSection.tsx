import React, { useState, useRef } from 'react';
import { ExhibitionContractConfig } from '../../../types';
import { uploadService } from '../../../services/upload/uploadService';
import {
  DEFAULT_CONTRACT_ACCENT_COLOR,
  formatContractHeaderDates,
  normalizeContractAccentColor,
} from '../../bookings/components/contractUtils';
import {
  FileText,
  Upload,
  Trash2,
  ArrowLeftRight,
  Loader2,
  AlignLeft,
  AlignRight,
  Image as ImageIcon,
} from 'lucide-react';

interface ContractBrandingSectionProps {
  contractConfig: ExhibitionContractConfig;
  onChange: (next: ExhibitionContractConfig) => void;
  previewInfo: {
    title: string;
    venue: string;
    city: string;
    state: string;
    startDate: string;
    endDate: string;
    startTime: string;
    endTime: string;
  };
  disabled?: boolean;
}

const fileToPngDataUrl = (file: File, maxDim = 900): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
};

export const ContractBrandingSection: React.FC<ContractBrandingSectionProps> = ({
  contractConfig,
  onChange,
  previewInfo,
  disabled = false,
}) => {
  const [uploadingSlot, setUploadingSlot] = useState<'left' | 'right' | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const leftInputRef = useRef<HTMLInputElement>(null);
  const rightInputRef = useRef<HTMLInputElement>(null);

  const logos = contractConfig.logos || {};
  const leftUrl = logos.leftUrl || '';
  const rightUrl = logos.rightUrl || '';
  const position = logos.position === 'left' ? 'left' : 'right';
  const leftFit = logos.leftFit === 'cover' ? 'cover' : 'contain';
  const rightFit = logos.rightFit === 'cover' ? 'cover' : 'contain';
  const showLogoBorder = logos.showBorder !== false;
  const accentColor = normalizeContractAccentColor(contractConfig.accentColor);
  const logoBorderColor = accentColor === DEFAULT_CONTRACT_ACCENT_COLOR ? '#facc15' : accentColor;

  const PRESET_ACCENT_COLORS = [
    { label: 'Classic Yellow', value: '#eab308' },
    { label: 'Royal Blue', value: '#09539b' },
    { label: 'Crimson Red', value: '#b91c1c' },
    { label: 'Emerald', value: '#059669' },
    { label: 'Slate', value: '#334155' },
    { label: 'Black', value: '#000000' },
  ];

  const updateLogos = (patch: Partial<NonNullable<ExhibitionContractConfig['logos']>>) => {
    onChange({
      ...contractConfig,
      logos: {
        ...logos,
        ...patch,
      },
    });
  };

  const handleUploadSlot = async (slot: 'left' | 'right', file?: File) => {
    if (!file || disabled) return;
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|svg)$/i.test(file.name)) {
      setUploadError(`"${file.name}" is not a supported image format.`);
      return;
    }

    try {
      setUploadError(null);
      setUploadingSlot(slot);
      const pngDataUrl = await fileToPngDataUrl(file, 900);
      let finalUrl = pngDataUrl;
      try {
        const uploaded = await uploadService.uploadImage(pngDataUrl, 'contract-logos');
        if (uploaded?.url) finalUrl = uploaded.url;
      } catch {
        // Fallback cleanly to compressed PNG data URL
      }

      if (slot === 'left') {
        updateLogos({ leftUrl: finalUrl });
      } else {
        updateLogos({ rightUrl: finalUrl });
      }
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to process contract logo image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSwapLogos = () => {
    if (disabled) return;
    updateLogos({
      leftUrl: rightUrl,
      rightUrl: leftUrl,
      leftFit: rightFit,
      rightFit: leftFit,
    });
  };

  // Compute live preview header strings from Step 1 event info
  const { datesLine, timingLine } = formatContractHeaderDates(
    previewInfo.startDate,
    previewInfo.endDate,
    previewInfo.startTime,
    previewInfo.endTime
  );
  const venueUpper = (previewInfo.venue || 'EXHIBITION VENUE').toUpperCase();
  const hallSuffix = contractConfig.hallText?.trim()
    ? `, ${contractConfig.hallText.trim().toUpperCase()}`
    : '';
  const cityUpper = (previewInfo.city || 'CITY').toUpperCase();
  const stateUpper = (previewInfo.state || 'TAMILNADU').toUpperCase();
  const website = contractConfig.website?.trim() || 'www.buoyantevents.com';

  const previewLogosBlock = (
    <div className="flex items-stretch gap-2 shrink-0">
      {[
        { url: leftUrl, fit: leftFit, label: 'Logo 1' },
        { url: rightUrl, fit: rightFit, label: 'Logo 2' },
      ].map((slot, idx) => (
        <div
          key={idx}
          className={`w-20 h-[72px] bg-white flex items-center justify-center overflow-hidden p-1 ${
            showLogoBorder ? 'border-2' : ''
          }`}
          style={showLogoBorder ? { borderColor: logoBorderColor } : undefined}
        >
          {slot.url ? (
            <img
              src={slot.url}
              alt={slot.label}
              className={`w-full h-full ${slot.fit === 'cover' ? 'object-cover' : 'object-contain'}`}
            />
          ) : (
            <span className="text-[9px] font-semibold text-slate-300 uppercase">{slot.label}</span>
          )}
        </div>
      ))}
    </div>
  );

  const previewTextBlock = (
    <div className="text-slate-900 leading-tight space-y-0.5 flex-1 min-w-0">
      <p className="text-sm font-black tracking-tight text-black">STALL REGISTRATION FORM</p>
      <p className="text-[10px] font-medium truncate">
        {venueUpper}
        {hallSuffix}
      </p>
      <p className="text-[10px] font-medium truncate">
        {cityUpper}, {stateUpper}, INDIA
      </p>
      <p className="text-[10px] font-medium truncate">{datesLine}</p>
      <p className="text-[10px] font-medium truncate">{timingLine}</p>
      <p className="text-[10px] font-medium truncate">{website}</p>
    </div>
  );

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 flex items-center justify-center">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
              5. Contract Form Branding &amp; Header Logos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Event name, dates, timings, venue, and codes auto-populate from above. Upload and position the contract header logos below.
            </p>
          </div>
        </div>
      </div>

      {/* Live Contract Form Header Preview */}
      <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
            Live Contract Form Header Preview
          </span>
          <span className="text-[10px] text-slate-400">Auto-synced with Step 1 Event Details</span>
        </div>
        <div className="bg-white p-4 rounded-lg border border-slate-300 border-r-4 border-r-[#b91c1c] shadow-2xs space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            {position === 'left' ? (
              <>
                {previewLogosBlock}
                {previewTextBlock}
              </>
            ) : (
              <>
                {previewTextBlock}
                {previewLogosBlock}
              </>
            )}
          </div>
          <div className="h-[2.5px] w-full" style={{ backgroundColor: accentColor }} />
          <p className="text-[9.5px] text-slate-700 leading-snug">
            We wish to participate in{' '}
            <strong className="text-black">
              {(previewInfo.title || 'YOUR EXHIBITION TITLE').toUpperCase()}
            </strong>
            , {venueUpper}, {cityUpper} as an Exhibitor...
          </p>
        </div>
      </div>

      {/* Placement & Swap Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Logo Block Position:
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => updateLogos({ position: 'right' })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
              position === 'right'
                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            <AlignRight className="w-3.5 h-3.5" />
            <span>Header Right (Default)</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => updateLogos({ position: 'left' })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
              position === 'left'
                ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            <AlignLeft className="w-3.5 h-3.5" />
            <span>Header Left</span>
          </button>
        </div>

        <button
          type="button"
          disabled={disabled || (!leftUrl && !rightUrl)}
          onClick={handleSwapLogos}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition-colors"
        >
          <ArrowLeftRight className="w-3.5 h-3.5 text-purple-600" />
          <span>Swap Logo 1 ↔ Logo 2</span>
        </button>
      </div>

      {/* Header Line Color & Logo Border Options */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Header Divider Color:
          </span>
          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 cursor-pointer">
            <input
              type="color"
              disabled={disabled}
              value={accentColor}
              onChange={(e) => onChange({ ...contractConfig, accentColor: e.target.value })}
              className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
              title="Pick custom divider color"
            />
            <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200 uppercase">
              {accentColor}
            </span>
          </label>
          <div className="flex items-center gap-1.5">
            {PRESET_ACCENT_COLORS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...contractConfig, accentColor: preset.value })}
                title={preset.label}
                className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                  accentColor === preset.value
                    ? 'scale-110 ring-2 ring-purple-500 ring-offset-1 border-white'
                    : 'border-slate-300 dark:border-slate-600 hover:scale-105'
                }`}
                style={{ backgroundColor: preset.value }}
              />
            ))}
          </div>
          {accentColor !== DEFAULT_CONTRACT_ACCENT_COLOR && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...contractConfig, accentColor: DEFAULT_CONTRACT_ACCENT_COLOR })}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 underline cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            disabled={disabled}
            checked={showLogoBorder}
            onChange={(e) => updateLogos({ showBorder: e.target.checked })}
            className="w-4 h-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
          />
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Show Border Line Around Logo Images
          </span>
        </label>
      </div>

      {uploadError && (
        <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {uploadError}
        </div>
      )}

      {/* 2 Logo Slot Uploaders */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(
          [
            {
              slot: 'left' as const,
              title: 'Header Logo 1 (Left Box)',
              subtitle: 'Main event logo (e.g. Interio Expo)',
              url: leftUrl,
              fit: leftFit,
              inputRef: leftInputRef,
            },
            {
              slot: 'right' as const,
              title: 'Header Logo 2 (Right Box)',
              subtitle: 'Concurrent / partner expo logo (optional)',
              url: rightUrl,
              fit: rightFit,
              inputRef: rightInputRef,
            },
          ]
        ).map((item) => (
          <div
            key={item.slot}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  {item.title}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.subtitle}</p>
              </div>
              {item.url && !disabled && (
                <button
                  type="button"
                  onClick={() =>
                    updateLogos(item.slot === 'left' ? { leftUrl: '' } : { rightUrl: '' })
                  }
                  className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg transition-colors cursor-pointer"
                  title="Remove logo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div
                className={`w-20 h-[72px] shrink-0 bg-white rounded flex items-center justify-center overflow-hidden p-1 ${
                  showLogoBorder ? 'border-2' : 'border border-dashed border-slate-300 dark:border-slate-600'
                }`}
                style={showLogoBorder ? { borderColor: logoBorderColor } : undefined}
              >
                {item.url ? (
                  <img
                    src={item.url}
                    alt={item.title}
                    className={`w-full h-full ${item.fit === 'cover' ? 'object-cover' : 'object-contain'}`}
                  />
                ) : (
                  <ImageIcon className="w-6 h-6 text-slate-300" />
                )}
              </div>

              <div className="flex-1 space-y-2 min-w-0">
                <input
                  ref={item.inputRef}
                  type="file"
                  accept="image/*"
                  disabled={disabled}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadSlot(item.slot, f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={disabled || uploadingSlot === item.slot}
                    onClick={() => item.inputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    {uploadingSlot === item.slot ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingSlot === item.slot ? 'Uploading...' : 'Upload Image'}</span>
                  </button>

                  <select
                    value={item.fit}
                    disabled={disabled}
                    onChange={(e) =>
                      updateLogos(
                        item.slot === 'left'
                          ? { leftFit: e.target.value as 'contain' | 'cover' }
                          : { rightFit: e.target.value as 'contain' | 'cover' }
                      )
                    }
                    className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    title="Logo sizing fit inside yellow frame"
                  >
                    <option value="contain">Fit: Contain</option>
                    <option value="cover">Fit: Fill / Cover</option>
                  </select>
                </div>

                <input
                  type="url"
                  disabled={disabled}
                  value={item.url.startsWith('data:') ? '' : item.url}
                  onChange={(e) =>
                    updateLogos(
                      item.slot === 'left'
                        ? { leftUrl: e.target.value }
                        : { rightUrl: e.target.value }
                    )
                  }
                  placeholder="Or paste image URL (https://...)"
                  className="w-full px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Optional Header Hall Suffix & Website */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Contract Hall / Pavilion Line <span className="text-slate-400 font-normal">(Optional)</span>
          </label>
          <input
            type="text"
            disabled={disabled}
            value={contractConfig.hallText || ''}
            onChange={(e) => onChange({ ...contractConfig, hallText: e.target.value })}
            placeholder="e.g. HALL - A | B | C"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-purple-600"
          />
          <p className="text-[10px] text-slate-400 mt-1">
            Appended after Venue Name on the contract header.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Contract Form Website <span className="text-slate-400 font-normal">(Default: www.buoyantevents.com)</span>
          </label>
          <input
            type="text"
            disabled={disabled}
            value={contractConfig.website || ''}
            onChange={(e) => onChange({ ...contractConfig, website: e.target.value })}
            placeholder="www.buoyantevents.com"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-purple-600"
          />
        </div>
      </div>
    </div>
  );
};
