"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, Plus, Trash2 } from "lucide-react";

import {
    finalizeSaleDocumentUploadAction,
    prepareSaleDocumentUploadAction,
} from "@/app/dashboard/sales/[saleId]/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    convertVehicleDocumentImageToPdf,
    isConvertibleVehicleDocumentImage,
} from "@/lib/documents/client-image-compression";
import {
    getDirectSaleDocumentTooLargeMessage,
    getUnsupportedDocumentTypeMessage,
    isAllowedDocumentFile,
    maxDirectSaleDocumentFileSizeBytes,
} from "@/lib/documents/upload-validation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

const maxPages = 4;

type UploadSlot = {
    id: string;
    file: File | null;
    uploaded: boolean;
};

type SaleDocumentPagesUploadFormProps = {
    saleId: string;
    documentType: "owner_id" | "commercial_register";
    documentLabel: string;
    existingCount: number;
    compressImagesAsPdf?: boolean;
};

function createSlot(id: string): UploadSlot {
    return { id, file: null, uploaded: false };
}

export function SaleDocumentPagesUploadForm({
    saleId,
    documentType,
    documentLabel,
    existingCount,
    compressImagesAsPdf = true,
}: SaleDocumentPagesUploadFormProps) {
    const inputId = useId();
    const router = useRouter();
    const [, startRefreshTransition] = useTransition();
    const [slots, setSlots] = useState<UploadSlot[]>(() =>
        existingCount < maxPages ? [createSlot("initial")] : [],
    );
    const [uploadedSinceRefresh, setUploadedSinceRefresh] = useState(0);
    const [isUploading, setIsUploading] = useState(false);
    const [progress, setProgress] = useState("");
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    useEffect(() => {
        setUploadedSinceRefresh(0);
        setSlots(existingCount < maxPages ? [createSlot("initial")] : []);
    }, [existingCount]);

    const openSlotCount = slots.filter((slot) => !slot.uploaded).length;
    const remainingCapacity = Math.max(
        0,
        maxPages - existingCount - uploadedSinceRefresh,
    );
    const canAddSlot = !isUploading && openSlotCount < remainingCapacity;
    const selectedSlots = slots.filter((slot) => !slot.uploaded && slot.file);

    function updateFile(slotId: string, file: File | null) {
        setErrorMessage(null);
        setSuccessMessage(null);
        setSlots((current) =>
            current.map((slot) => (slot.id === slotId ? { ...slot, file } : slot)),
        );
    }

    function addSlot() {
        if (!canAddSlot) return;
        setSlots((current) => [...current, createSlot(crypto.randomUUID())]);
    }

    function removeSlot(slotId: string) {
        setSlots((current) => {
            const next = current.filter((slot) => slot.id !== slotId);
            return next.length > 0 ? next : current;
        });
    }

    async function uploadSelectedPages() {
        if (isUploading || selectedSlots.length === 0) {
            if (selectedSlots.length === 0) {
                setErrorMessage("Bitte wähle mindestens eine Seite aus.");
            }
            return;
        }

        if (selectedSlots.length > remainingCapacity) {
            setErrorMessage(`Für diesen Dokumenttyp sind maximal ${maxPages} Seiten erlaubt.`);
            return;
        }

        const invalidFile = selectedSlots.find(({ file }) =>
            !file || !isAllowedDocumentFile(file),
        );
        if (invalidFile?.file) {
            setErrorMessage(
                `${invalidFile.file.name}: ${getUnsupportedDocumentTypeMessage()}`,
            );
            return;
        }

        const oversizedFile = selectedSlots.find(
            ({ file }) => file && file.size > maxDirectSaleDocumentFileSizeBytes,
        );
        if (oversizedFile?.file) {
            setErrorMessage(
                `${oversizedFile.file.name}: ${getDirectSaleDocumentTooLargeMessage()}`,
            );
            return;
        }

        setIsUploading(true);
        setErrorMessage(null);
        setSuccessMessage(null);
        const supabase = createBrowserSupabaseClient();
        const completedSlotIds: string[] = [];
        const failures: string[] = [];

        try {
            for (let index = 0; index < selectedSlots.length; index += 1) {
                const slot = selectedSlots[index];
                const sourceFile = slot.file;
                if (!sourceFile) continue;

                setProgress(`Seite ${index + 1} von ${selectedSlots.length} wird gespeichert …`);

                try {
                    const file =
                        compressImagesAsPdf && isConvertibleVehicleDocumentImage(sourceFile)
                            ? await convertVehicleDocumentImageToPdf(sourceFile, {
                                  maxSizeBytes: maxDirectSaleDocumentFileSizeBytes,
                              })
                            : sourceFile;

                    if (file.size > maxDirectSaleDocumentFileSizeBytes) {
                        throw new Error(getDirectSaleDocumentTooLargeMessage());
                    }

                    const uploadInput = {
                        saleId,
                        documentType,
                        documentLabel,
                        originalFileName: file.name,
                        mimeType: file.type || "application/octet-stream",
                        fileSize: file.size,
                    };
                    const preparedUpload = await prepareSaleDocumentUploadAction(uploadInput);
                    const { error: uploadError } = await supabase.storage
                        .from(preparedUpload.bucket)
                        .uploadToSignedUrl(preparedUpload.path, preparedUpload.token, file, {
                            contentType: file.type || "application/octet-stream",
                            upsert: false,
                        });

                    if (uploadError) {
                        throw new Error(
                            "Datei konnte nicht in den privaten Speicher hochgeladen werden.",
                        );
                    }

                    await finalizeSaleDocumentUploadAction({
                        ...uploadInput,
                        path: preparedUpload.path,
                    });
                    completedSlotIds.push(slot.id);
                } catch (error) {
                    failures.push(
                        `${sourceFile.name}: ${error instanceof Error ? error.message : "Upload fehlgeschlagen."}`,
                    );
                }
            }

            if (completedSlotIds.length > 0) {
                setSlots((current) =>
                    current.map((slot) =>
                        completedSlotIds.includes(slot.id)
                            ? { ...slot, file: null, uploaded: true }
                            : slot,
                    ),
                );
                setUploadedSinceRefresh((current) => current + completedSlotIds.length);
                setSuccessMessage(
                    `${completedSlotIds.length} ${completedSlotIds.length === 1 ? "Seite wurde" : "Seiten wurden"} gespeichert.`,
                );
                startRefreshTransition(() => router.refresh());
            }

            if (failures.length > 0) {
                setErrorMessage(failures.join(" "));
            }
        } finally {
            setProgress("");
            setIsUploading(false);
        }
    }

    return (
        <div className="mt-4 rounded-2xl border border-dashed border-cyan-200 bg-cyan-50/40 p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="text-sm font-extrabold text-slate-950">
                        Weitere {documentLabel}-Seiten hinzufügen
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-600">
                        Lade pro Seite eine Datei hoch. Jede Seite wird separat und privat gespeichert; insgesamt sind maximal vier Seiten je Dokumenttyp möglich.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addSlot}
                    disabled={!canAddSlot}
                    className="shrink-0 rounded-xl border-cyan-200 bg-white font-bold text-cyan-800"
                >
                    <Plus className="mr-1 size-4" />
                    +1 Uploadfeld
                </Button>
            </div>

            {slots.length > 0 ? (
                <div className="mt-3 space-y-2">
                    {slots.map((slot, index) => {
                        const pageNumber = existingCount + index + 1;

                        return (
                            <div key={slot.id} className="flex items-center gap-2 rounded-xl bg-white p-2">
                                <label className="min-w-24 text-xs font-bold text-slate-600" htmlFor={`${inputId}-${slot.id}`}>
                                    {slot.uploaded ? "Gespeichert" : `Seite ${pageNumber}`}
                                </label>
                                {slot.uploaded ? (
                                    <p className="min-w-0 flex-1 text-xs font-semibold text-emerald-700">Datei wurde in der Verkaufsakte gespeichert.</p>
                                ) : (
                                    <Input
                                        id={`${inputId}-${slot.id}`}
                                        type="file"
                                        accept="application/pdf,image/jpeg,image/png,image/webp"
                                        disabled={isUploading}
                                        onChange={(event) =>
                                            updateFile(slot.id, event.currentTarget.files?.[0] ?? null)
                                        }
                                        className="h-10 min-w-0 flex-1 rounded-lg border-slate-200 bg-white text-xs file:mr-2 file:rounded-md file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-xs file:font-bold"
                                    />
                                )}
                                {!slot.uploaded && slots.length > 1 ? (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Leeres Uploadfeld entfernen"
                                        disabled={isUploading}
                                        onClick={() => removeSlot(slot.id)}
                                        className="size-9 shrink-0 text-slate-500"
                                    >
                                        <Trash2 className="size-4" />
                                    </Button>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            ) : (
                <p className="mt-3 rounded-xl bg-white p-3 text-xs font-bold text-slate-600">
                    Das Maximum von vier Seiten für diesen Dokumenttyp ist erreicht.
                </p>
            )}

            {selectedSlots.length > 0 ? (
                <Button
                    type="button"
                    onClick={uploadSelectedPages}
                    disabled={isUploading}
                    className="mt-3 rounded-xl bg-cyan-700 font-extrabold text-white hover:bg-cyan-800"
                >
                    {isUploading ? <Loader2 className="mr-2 size-4 animate-spin" /> : <FileUp className="mr-2 size-4" />}
                    {isUploading ? progress || "Wird hochgeladen …" : "Ausgewählte Seiten hochladen"}
                </Button>
            ) : null}

            {errorMessage ? <p className="mt-3 rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">{errorMessage}</p> : null}
            {successMessage ? <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-700">{successMessage}</p> : null}
        </div>
    );
}
