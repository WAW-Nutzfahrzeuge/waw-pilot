"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
    ArrowUpRight,
    FileWarning,
    Plus,
    Search,
    ShoppingCart,
    Wallet,
} from "lucide-react";

import type { PurchaseCaseRow } from "@/lib/purchases/purchase-queries";
import {
    getPurchaseDocumentStatusLabel,
    getPurchaseDocumentStatusTone,
    getPurchasePaymentStatusLabel,
    getPurchasePaymentStatusTone,
    getPurchaseStatusLabel,
    getPurchaseStatusTone,
} from "@/lib/purchases/purchase-helpers";
import { formatCurrency } from "@/lib/format/currency";
import { formatDate } from "@/lib/format/date";
import {
    getPurchaseMonthOptions,
    getPurchaseVatForMonth,
} from "@/lib/purchases/purchase-month-summary";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { CompactStatCard } from "@/components/cards/compact-stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    compareNumberedReferences,
    type SortDirection,
} from "@/lib/sorting/numbered-reference-sort";

type PurchasesOverviewProps = {
    purchases: PurchaseCaseRow[];
    currentInventoryValueNet: number;
};

type PurchaseFilter = "all" | "open" | "paid" | "documents" | "completed";

export function PurchasesOverview({
    purchases,
    currentInventoryValueNet,
}: PurchasesOverviewProps) {
    const router = useRouter();
    const [query, setQuery] = useState("");
    const [filter, setFilter] = useState<PurchaseFilter>("all");
    const [sortDirection, setSortDirection] = useState<SortDirection>("ascending");
    const [selectedMonth, setSelectedMonth] = useState("all");
    const purchaseMonths = useMemo(
        () => getPurchaseMonthOptions(purchases),
        [purchases],
    );
    const purchaseVatForSelectedMonth = useMemo(
        () => getPurchaseVatForMonth(purchases, selectedMonth),
        [purchases, selectedMonth],
    );
    const purchaseOverviewData = useMemo(() => {
        const index = new Map<string, string>();
        const summary = {
            completedPurchases: 0,
            incompleteDocuments: 0,
            openPayments: 0,
            paidPurchases: 0,
        };

        for (const purchase of purchases) {
            index.set(
                purchase.id,
                [
                    purchase.purchase_number,
                    purchase.seller_name,
                    purchase.vehicle_name,
                    purchase.vin,
                    purchase.notes,
                    getPurchaseStatusLabel(purchase.status),
                    getPurchasePaymentStatusLabel(purchase.payment_status),
                    getPurchaseDocumentStatusLabel(purchase.document_check_status),
                ]
                    .filter(Boolean)
                    .join(" ")
                    .toLowerCase(),
            );

            if (purchase.payment_status !== "paid") {
                summary.openPayments += 1;
            } else {
                summary.paidPurchases += 1;
            }

            if (purchase.document_check_status !== "complete") {
                summary.incompleteDocuments += 1;
            }

            if (purchase.status === "completed") {
                summary.completedPurchases += 1;
            }

        }

        return {
            searchIndex: index,
            summary,
        };
    }, [purchases]);

    const purchaseSearchIndex = purchaseOverviewData.searchIndex;
    const purchaseSummary = purchaseOverviewData.summary;

    const filteredPurchases = useMemo(() => {
        const normalizedQuery = query.trim().toLowerCase();

        return purchases
            .filter((purchase) => {
                const matchesMonth =
                    selectedMonth === "all" ||
                    purchase.purchase_date.slice(0, 7) === selectedMonth;
                if (!matchesMonth) return false;

                const matchesFilter =
                    filter === "all" ||
                    (filter === "open" && purchase.payment_status !== "paid") ||
                    (filter === "paid" && purchase.payment_status === "paid") ||
                    (filter === "documents" &&
                        purchase.document_check_status !== "complete") ||
                    (filter === "completed" && purchase.status === "completed");

                if (!matchesFilter) return false;

                if (!normalizedQuery) return true;

                return purchaseSearchIndex.get(purchase.id)?.includes(normalizedQuery) ?? false;
            })
            .sort((firstPurchase, secondPurchase) =>
                compareNumberedReferences(
                    firstPurchase.purchase_number,
                    secondPurchase.purchase_number,
                    sortDirection,
                ),
            );
    }, [filter, purchases, purchaseSearchIndex, query, selectedMonth, sortDirection]);

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Fahrzeug ankaufen"
                title="Fahrzeugankäufe"
                description="Erfasse gekaufte Fahrzeuge inklusive Verkäuferdaten, Einkaufspreis, Zahlung und Dokumenten. Das Fahrzeug wird anschließend im Bestand geführt."
                action={
                    <Button
                        asChild
                        className="rounded-2xl bg-cyan-700 font-bold text-white hover:bg-cyan-800"
                    >
                        <Link href="/dashboard/ankauf/new">
                            <Plus className="mr-2 size-4" />
                            Neuen Ankauf erfassen
                        </Link>
                    </Button>
                }
            />

            <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                <PurchaseStatCard
                    label="Fahrzeugankäufe"
                    value={purchases.length}
                    description="gesamt erfasst"
                    icon={ShoppingCart}
                />
                <PurchaseStatCard
                    label="Aktueller Bestandswert netto"
                    value={formatCurrency(currentInventoryValueNet)}
                    description="nicht verkaufte Fahrzeuge"
                    icon={Wallet}
                />
                <PurchaseStatCard
                    label="Offene Zahlungen"
                    value={purchaseSummary.openPayments}
                    description={`${purchaseSummary.paidPurchases} bezahlt`}
                    icon={Wallet}
                    danger={purchaseSummary.openPayments > 0}
                />
                <PurchaseStatCard
                    label="Dokumente prüfen"
                    value={purchaseSummary.incompleteDocuments}
                    description="fehlend oder zu prüfen"
                    icon={FileWarning}
                    danger={purchaseSummary.incompleteDocuments > 0}
                />
                <PurchaseStatCard
                    label="Umsatzsteuer (Einkauf)"
                    value={formatCurrency(purchaseVatForSelectedMonth)}
                    description={
                        selectedMonth === "all"
                            ? "Erfasste Steuerbeträge · alle Ankaufsmonate"
                            : `Erfasste Steuerbeträge · ${formatPurchaseMonthLabel(selectedMonth)}`
                    }
                    icon={Wallet}
                />
            </section>

            <Card className="overflow-hidden rounded-3xl border-slate-200 bg-white/90 shadow-sm">
                <CardContent className="p-0">
                    <div className="border-b border-slate-200 bg-white p-5">
                        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                            <div>
                                <h2 className="text-xl font-extrabold text-slate-950">
                                    Fahrzeugankäufe
                                </h2>
                                <p className="mt-1 text-sm font-medium text-slate-500">
                                    Suche nach Verkäufer, Fahrzeug, VIN, Ankaufsnummer oder Status.
                                </p>
                            </div>

                            <div className="flex w-full flex-col gap-3 sm:flex-row xl:max-w-4xl">
                                <div className="relative min-w-0 flex-1">
                                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                                    <Input
                                        value={query}
                                        onChange={(event) => setQuery(event.target.value)}
                                        placeholder="Ankauf suchen..."
                                        className="h-11 rounded-2xl border-slate-200 bg-slate-50 pl-10 font-medium"
                                    />
                                </div>
                                <Select
                                    value={sortDirection}
                                    onValueChange={(value) => setSortDirection(value as SortDirection)}
                                >
                                    <SelectTrigger
                                        aria-label="Fahrzeugankäufe sortieren"
                                        className="h-11 w-full rounded-2xl border-slate-200 bg-slate-50 font-bold sm:w-44"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ascending">Aufsteigend</SelectItem>
                                        <SelectItem value="descending">Absteigend</SelectItem>
                                    </SelectContent>
                                </Select>
                                <Select
                                    value={selectedMonth}
                                    onValueChange={(value) => setSelectedMonth(value)}
                                >
                                    <SelectTrigger
                                        aria-label="Fahrzeugankäufe nach Monat filtern"
                                        className="h-11 w-full rounded-2xl border-slate-200 bg-slate-50 font-bold sm:w-52"
                                    >
                                        <SelectValue placeholder="Monat auswählen" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Alle Monate</SelectItem>
                                        {purchaseMonths.map((month) => (
                                            <SelectItem key={month} value={month}>
                                                {formatPurchaseMonthLabel(month)}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="mt-5 overflow-x-auto">
                            <div className="inline-grid min-w-max grid-cols-5 gap-1 rounded-2xl bg-slate-100 p-1">
                                <PurchaseFilterButton
                                    active={filter === "all"}
                                    onClick={() => setFilter("all")}
                                    label="Alle Ankäufe"
                                    count={purchases.length}
                                />
                                <PurchaseFilterButton
                                    active={filter === "open"}
                                    onClick={() => setFilter("open")}
                                    label="Offen"
                                    count={purchaseSummary.openPayments}
                                />
                                <PurchaseFilterButton
                                    active={filter === "paid"}
                                    onClick={() => setFilter("paid")}
                                    label="Bezahlt"
                                    count={purchaseSummary.paidPurchases}
                                />
                                <PurchaseFilterButton
                                    active={filter === "documents"}
                                    onClick={() => setFilter("documents")}
                                    label="Dokumente"
                                    count={purchaseSummary.incompleteDocuments}
                                />
                                <PurchaseFilterButton
                                    active={filter === "completed"}
                                    onClick={() => setFilter("completed")}
                                    label="Abgeschlossen"
                                    count={purchaseSummary.completedPurchases}
                                />
                            </div>
                        </div>
                    </div>

                    <div>
                        <div className="grid gap-4 p-4 md:hidden">
                            {filteredPurchases.map((purchase) => (
                                <PurchaseMobileCard key={purchase.id} purchase={purchase} />
                            ))}

                            {filteredPurchases.length === 0 ? <EmptyPurchasesState /> : null}
                        </div>

                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full min-w-[1280px] table-fixed text-left">
                                <colgroup>
                                    <col className="w-[135px]" />
                                    <col className="w-[150px]" />
                                    <col className="w-[190px]" />
                                    <col className="w-[105px]" />
                                    <col className="w-[115px]" />
                                    <col className="w-[115px]" />
                                    <col className="w-[110px]" />
                                    <col className="w-[110px]" />
                                    <col className="w-[110px]" />
                                    <col className="w-[140px]" />
                                </colgroup>
                                <thead className="bg-slate-50 text-xs font-extrabold uppercase tracking-wide text-slate-500">
                                <tr>
                                    <th className="px-3 py-4">Ankauf</th>
                                    <th className="px-3 py-4">Verkäufer</th>
                                    <th className="px-3 py-4">Fahrzeug</th>
                                    <th className="px-3 py-4">Rechnungsdatum</th>
                                    <th className="px-3 py-4">Netto</th>
                                    <th className="bg-amber-100/70 px-3 py-4">Umsatzsteuer</th>
                                    <th className="px-3 py-4">Status</th>
                                    <th className="px-3 py-4">Zahlung</th>
                                    <th className="px-3 py-4">Dokumente</th>
                                    <th className="px-3 py-4 text-right">Aktionen</th>
                                </tr>
                                </thead>

                                <tbody className="divide-y divide-slate-100">
                                {filteredPurchases.map((purchase) => (
                                    <tr
                                        key={purchase.id}
                                        onClick={() => {
                                            router.push(`/dashboard/ankauf/${purchase.id}`);
                                        }}
                                        className="group cursor-pointer bg-white transition-colors hover:bg-cyan-50/30"
                                    >
                                        <td className="px-3 py-5">
                                            <p className="font-extrabold text-cyan-700">
                                                {purchase.purchase_number ?? "Ohne Nummer"}
                                            </p>
                                            <p className="mt-1 break-all text-xs font-semibold text-slate-500">
                                                {purchase.id}
                                            </p>
                                        </td>

                                        <td className="truncate px-3 py-5" title={purchase.seller_name ?? "—"}>
                                            <p className="truncate font-bold text-slate-950">
                                                {purchase.seller_name ?? "—"}
                                            </p>
                                        </td>

                                        <td className="px-3 py-5">
                                            <p className="truncate font-bold text-slate-950" title={purchase.vehicle_name ?? "—"}>
                                                {purchase.vehicle_name ?? "—"}
                                            </p>
                                            <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-500">
                                                {purchase.vin ?? "—"}
                                            </p>
                                        </td>

                                        <td className="whitespace-nowrap px-3 py-5">
                                            <p className="text-sm font-semibold text-slate-700">
                                                {formatDate(purchase.purchase_date)}
                                            </p>
                                        </td>

                                        <td className="whitespace-nowrap px-3 py-5">
                                            <p className="font-extrabold text-slate-950">
                                                {formatCurrency(purchase.net_amount)}
                                            </p>
                                        </td>

                                        <td className="whitespace-nowrap bg-amber-50/70 px-3 py-5">
                                            <p className="font-extrabold text-slate-950">
                                                {formatCurrency(purchase.vat_amount)}
                                            </p>
                                        </td>

                                        <td className="px-3 py-5">
                                            <StatusBadge tone={getPurchaseStatusTone(purchase.status)}>
                                                {getPurchaseStatusLabel(purchase.status)}
                                            </StatusBadge>
                                        </td>

                                        <td className="px-3 py-5">
                                            <StatusBadge
                                                tone={getPurchasePaymentStatusTone(
                                                    purchase.payment_status,
                                                )}
                                            >
                                                {getPurchasePaymentStatusLabel(purchase.payment_status)}
                                            </StatusBadge>
                                        </td>

                                        <td className="px-3 py-5">
                                            <StatusBadge
                                                tone={getPurchaseDocumentStatusTone(
                                                    purchase.document_check_status,
                                                )}
                                            >
                                                {getPurchaseDocumentStatusLabel(
                                                    purchase.document_check_status,
                                                )}
                                            </StatusBadge>
                                        </td>

                                        <td
                                            className="px-3 py-5"
                                            onClick={(event) => event.stopPropagation()}
                                        >
                                            <div className="flex justify-end gap-2">
                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="sm"
                                                    className="rounded-xl font-bold"
                                                >
                                                    <Link href={`/dashboard/ankauf/${purchase.id}`}>
                                                        Öffnen
                                                        <ArrowUpRight className="ml-1 size-3.5" />
                                                    </Link>
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                </tbody>
                            </table>

                            {filteredPurchases.length === 0 ? <EmptyPurchasesState /> : null}
                        </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

function PurchaseMobileCard({ purchase }: { purchase: PurchaseCaseRow }) {
    const router = useRouter();

    return (
        <div
            onClick={() => {
                router.push(`/dashboard/ankauf/${purchase.id}`);
            }}
            className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 active:scale-[0.99]"
        >
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="font-extrabold text-cyan-700">
                        {purchase.purchase_number ?? "Ohne Nummer"}
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-950">
                        {purchase.seller_name ?? "—"}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                        {formatDate(purchase.purchase_date)}
                    </p>
                </div>

                <StatusBadge tone={getPurchaseStatusTone(purchase.status)}>
                    {getPurchaseStatusLabel(purchase.status)}
                </StatusBadge>
            </div>

            <div className="mt-4 rounded-2xl bg-slate-50 p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                    Fahrzeug
                </p>
                <p className="mt-1 text-sm font-extrabold text-slate-950">
                    {purchase.vehicle_name ?? "—"}
                </p>
                <p className="mt-1 break-all font-mono text-xs font-bold text-slate-500">
                    {purchase.vin ?? "—"}
                </p>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
                <PurchaseMobileInfoBox
                    label="Netto"
                    value={formatCurrency(purchase.net_amount)}
                />
                <PurchaseMobileInfoBox
                    label="Zahlung"
                    value={getPurchasePaymentStatusLabel(purchase.payment_status)}
                />
                <PurchaseMobileInfoBox
                    label="Dokumente"
                    value={getPurchaseDocumentStatusLabel(purchase.document_check_status)}
                />
            </div>

            <div
                className="mt-4"
                onClick={(event) => event.stopPropagation()}
            >
                <Button
                    asChild
                    variant="outline"
                    className="h-11 w-full rounded-2xl font-bold"
                >
                    <Link href={`/dashboard/ankauf/${purchase.id}`}>Öffnen</Link>
                </Button>
            </div>
        </div>
    );
}

function PurchaseFilterButton({
                                  active,
                                  onClick,
                                  label,
                                  count,
                              }: {
    active: boolean;
    onClick: () => void;
    label: string;
    count: number;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={
                active
                    ? "flex h-10 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-extrabold text-slate-950 shadow-sm"
                    : "flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-slate-500 transition hover:text-slate-950"
            }
        >
            <span>{label}</span>
            <span
                className={
                    active
                        ? "rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-extrabold text-cyan-700"
                        : "rounded-full bg-white/70 px-2 py-0.5 text-xs font-extrabold text-slate-400"
                }
            >
                {count}
            </span>
        </button>
    );
}

function formatPurchaseMonthLabel(month: string): string {
    const [year, monthNumber] = month.split("-").map(Number);
    if (!year || !monthNumber) return month;

    return new Intl.DateTimeFormat("de-DE", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
    }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

function PurchaseStatCard({
                              label,
                              value,
                              description,
                              icon: Icon,
                              danger = false,
                          }: {
    label: string;
    value: string | number;
    description: string;
    icon: typeof ShoppingCart;
    danger?: boolean;
}) {
    return (
        <CompactStatCard
            label={label}
            value={value}
            description={description}
            icon={Icon}
            tone={danger ? "danger" : "info"}
        />
    );
}

function PurchaseMobileInfoBox({
                                   label,
                                   value,
                               }: {
    label: string;
    value: string;
}) {
    return (
        <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                {label}
            </p>
            <p className="mt-1 line-clamp-2 text-sm font-extrabold text-slate-950">
                {value}
            </p>
        </div>
    );
}

function EmptyPurchasesState() {
    return (
        <div className="flex min-h-72 flex-col items-center justify-center p-8 text-center">
            <div className="flex size-14 items-center justify-center rounded-3xl bg-slate-100 text-slate-500">
                <ShoppingCart className="size-6" />
            </div>
            <h3 className="mt-4 text-lg font-extrabold text-slate-950">
                Noch keine Ankäufe erfasst.
            </h3>
            <p className="mt-2 max-w-md text-sm font-medium text-slate-500">
                Lege einen Ankauf an, um ein gekauftes Fahrzeug in den Bestand
                aufzunehmen.
            </p>
        </div>
    );
}
