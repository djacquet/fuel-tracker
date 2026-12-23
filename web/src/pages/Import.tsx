import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type JSX } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import { AppPage } from '@/components/AppPage';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PreviewStep } from '@/import/PreviewStep';
import { ResultStep } from '@/import/ResultStep';
import { UploadStep } from '@/import/UploadStep';
import { defaultChoices, toMapping, type VehicleChoice } from '@/import/vehicleChoices';
import { VehiclesStep } from '@/import/VehiclesStep';
import { postImport } from '@/lib/api';
import { flagRows, readGasBuddyFile, type ParsedFile } from '@/lib/gasbuddyCsv';
import { fillupsKey, stationsKey, useVehicles, vehiclesKey } from '@/lib/queries';
import { useRealtime } from '@/realtime/useRealtime';

type Step = 'upload' | 'vehicles' | 'preview' | 'result';

const steps: { id: Step; label: string }[] = [
  { id: 'upload', label: 'Upload' },
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'preview', label: 'Preview' },
  { id: 'result', label: 'Result' },
];

export function Import(): JSX.Element {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const vehicles = useVehicles();
  const realtime = useRealtime();
  const [step, setStep] = useState<Step>('upload');
  const [files, setFiles] = useState<ParsedFile[]>([]);
  const [choices, setChoices] = useState<VehicleChoice[]>([]);
  const [importId, setImportId] = useState<string | null>(null);
  const importer = useMutation({
    mutationFn: postImport,
    onSuccess: async () => {
      setStep('result');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [vehiclesKey] }),
        queryClient.invalidateQueries({ queryKey: [fillupsKey] }),
        queryClient.invalidateQueries({ queryKey: [stationsKey] }),
      ]);
    },
  });
  /** Null shows today's plain "Importing…": real-time is off or not connected, and no events have come in. */
  const progress = (importId ? realtime.imports.get(importId) : undefined) ?? (realtime.isConnected ? [] : null);

  const rows = useMemo(() => files.flatMap((file) => file.rows), [files]);
  const unparseable = useMemo(() => files.flatMap((file) => file.unparseable), [files]);
  const flagged = useMemo(() => flagRows(rows), [rows]);

  if (user?.isAnonymous) {
    return <Navigate to="/dashboard" replace />;
  }

  async function pickFiles(picked: File[]): Promise<void> {
    importer.reset();
    setFiles(await Promise.all(picked.map(readGasBuddyFile)));
  }

  function toVehicles(): void {
    const names = [...new Set(rows.map((row) => row.vehicle).filter((name) => name.length > 0))];
    setChoices(defaultChoices(names, vehicles.data ?? [], choices));
    setStep('vehicles');
  }

  function startOver(): void {
    importer.reset();
    setFiles([]);
    setChoices([]);
    setStep('upload');
  }

  function startImport(): void {
    const id = crypto.randomUUID();
    setImportId(id);
    importer.mutate({ importId: id, rows, vehicles: choices.map(toMapping) });
  }

  const stepIndex = steps.findIndex((s) => s.id === step);

  return (
    <AppPage title="Import">
      <ol className="flex flex-wrap gap-2 text-sm">
        {steps.map((s, index) => (
          <li
            key={s.id}
            aria-current={s.id === step ? 'step' : undefined}
            className={
              s.id === step
                ? 'rounded-full bg-primary px-3 py-1 text-primary-foreground'
                : `rounded-full border px-3 py-1 ${index < stepIndex ? '' : 'text-muted-foreground'}`
            }
          >
            {index + 1}. {s.label}
          </li>
        ))}
      </ol>
      <Card>
        <CardHeader>
          <CardTitle>{steps[stepIndex]?.label}</CardTitle>
        </CardHeader>
        <CardContent>
          {step === 'upload' && (
            <>
              <UploadStep
                canContinue={vehicles.isSuccess}
                files={files}
                onFiles={(picked) => void pickFiles(picked)}
                onNext={toVehicles}
              />
              {vehicles.isError && (
                <p role="alert" className="mt-4 text-sm text-destructive">
                  Could not load your vehicles from the API.
                </p>
              )}
            </>
          )}
          {step === 'vehicles' && (
            <VehiclesStep
              choices={choices}
              existing={vehicles.data ?? []}
              onBack={(current) => {
                setChoices(current);
                setStep('upload');
              }}
              onNext={(current) => {
                setChoices(current);
                setStep('preview');
              }}
            />
          )}
          {step === 'preview' && (
            <PreviewStep
              error={importer.error?.message ?? null}
              flagged={flagged}
              isImporting={importer.isPending}
              onBack={() => setStep('vehicles')}
              onImport={startImport}
              progress={progress}
              rows={rows}
              unparseable={unparseable}
            />
          )}
          {step === 'result' && importer.data && (
            <ResultStep onImportMore={startOver} result={importer.data} />
          )}
        </CardContent>
      </Card>
    </AppPage>
  );
}
