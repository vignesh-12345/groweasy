'use client';

import { useCallback, useState } from 'react';
import { useDropzone, FileRejection } from 'react-dropzone';
import { UploadCloud, FileSpreadsheet, AlertCircle } from 'lucide-react';
import clsx from 'clsx';

const MAX_SIZE_BYTES = 5 * 1024 * 1024; // matches the backend's MAX_UPLOAD_MB default

interface DropzoneProps {
  onFileAccepted: (file: File) => void;
  disabled?: boolean;
}

export function Dropzone({ onFileAccepted, disabled }: DropzoneProps) {
  const [rejection, setRejection] = useState<string | null>(null);

  const onDrop = useCallback(
    (accepted: File[], rejected: FileRejection[]) => {
      if (rejected.length > 0) {
        const first = rejected[0];
        const reason =
          first.errors[0]?.code === 'file-too-large'
            ? `File is larger than ${MAX_SIZE_BYTES / (1024 * 1024)}MB.`
            : first.errors[0]?.code === 'file-invalid-type'
              ? 'Only .csv files are supported.'
              : (first.errors[0]?.message ?? 'This file could not be accepted.');
        setRejection(reason);
        return;
      }
      setRejection(null);
      if (accepted[0]) onFileAccepted(accepted[0]);
    },
    [onFileAccepted]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    disabled,
    multiple: false,
    maxSize: MAX_SIZE_BYTES,
    accept: { 'text/csv': ['.csv'], 'application/vnd.ms-excel': ['.csv'] },
  });

  return (
    <div>
      <div
        {...getRootProps()}
        className={clsx(
          'group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition',
          isDragActive
            ? 'border-ember-500 bg-ember-50 dark:bg-ember-500/10'
            : 'border-zinc-300 hover:border-ember-400 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:border-ember-400 dark:hover:bg-zinc-900',
          disabled && 'pointer-events-none opacity-50'
        )}
      >
        <input {...getInputProps()} />
        <div
          className={clsx(
            'mb-4 flex h-14 w-14 items-center justify-center rounded-full transition',
            isDragActive ? 'bg-ember-500 text-white' : 'bg-zinc-100 text-zinc-400 group-hover:text-ember-500 dark:bg-zinc-800'
          )}
        >
          {isDragActive ? <FileSpreadsheet className="h-6 w-6" /> : <UploadCloud className="h-6 w-6" />}
        </div>
        <p className="font-display text-base font-medium text-zinc-800 dark:text-zinc-100">
          {isDragActive ? 'Drop the CSV here' : 'Drag & drop your CSV file here'}
        </p>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          or <span className="font-medium text-ember-600 dark:text-ember-400">click to browse</span> - any column layout works
        </p>
        <p className="mt-3 text-xs text-zinc-400 dark:text-zinc-600">Supported file: .csv (max 5MB)</p>
      </div>

      {rejection && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" /> {rejection}
        </p>
      )}
    </div>
  );
}
