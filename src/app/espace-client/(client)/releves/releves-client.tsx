"use client";

import { useState, useMemo } from "react";
import jsPDF from "jspdf";

type AccountInfo = { id: number; label: string; iban: string; balance: number; type: string };
type Transaction = { date: string; description: string; amount: number };

const MONTHS_FR = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

function fmtNum(n: number) {
  const parts = Math.abs(n).toFixed(2).split(".");
  const intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return intPart + "," + parts[1];
}
function fmtAmt(n: number) {
  return fmtNum(n);
}
function fmtSigned(n: number) {
  const prefix = n < 0 ? "-" : "";
  return prefix + fmtNum(n);
}

function parseDate(d: string) {
  const [dd, mm, yyyy] = d.split("/").map(Number);
  return { day: dd, month: mm, year: yyyy };
}
function periodKey(d: string) {
  const { month, year } = parseDate(d);
  return `${year}-${String(month).padStart(2, "0")}`;
}
function sortKey(d: string) {
  const { day, month, year } = parseDate(d);
  return `${year}${String(month).padStart(2, "0")}${String(day).padStart(2, "0")}`;
}
function fmtIBAN(iban: string) {
  return iban.replace(/\s/g, "").replace(/(.{4})/g, "$1 ").trim();
}

interface TxB extends Transaction { runningBalance: number }

export default function RelevesClient({
  accounts,
  transactionsByAccount,
  clientName,
  clientNumber,
  clientAddress,
}: {
  accounts: AccountInfo[];
  transactionsByAccount: Record<number, Transaction[]>;
  clientName: string;
  clientNumber: string;
  clientAddress: string;
}) {
  const [selectedAcctId, setSelectedAcctId] = useState(accounts[0]?.id ?? 0);
  const [selectedPeriod, setSelectedPeriod] = useState<string>("latest");
  const [toast, setToast] = useState("");

  const notify = (msg: string) => { setToast(msg); setTimeout(() => setToast(""), 3000); };
  const selectedAcct = accounts.find((a) => a.id === selectedAcctId);
  const allTxs = transactionsByAccount[selectedAcctId] || [];

  const { txsWithBalance, periods, openingBalance } = useMemo(() => {
    const sorted = [...allTxs].sort((a, b) => sortKey(a.date).localeCompare(sortKey(b.date)));
    const totalSum = sorted.reduce((s, t) => s + t.amount, 0);
    const opening = (selectedAcct?.balance ?? 0) - totalSum;
    let running = opening;
    const withBalance: TxB[] = sorted.map((tx) => {
      running += tx.amount;
      return { ...tx, runningBalance: running };
    });
    const pSet = new Set<string>();
    sorted.forEach((tx) => pSet.add(periodKey(tx.date)));
    return { txsWithBalance: withBalance, periods: Array.from(pSet).sort(), openingBalance: opening };
  }, [allTxs, selectedAcct?.balance]);

  const effectivePeriod = selectedPeriod === "latest" && periods.length > 0 ? periods[periods.length - 1] : selectedPeriod;

  const filteredTxs = useMemo(() => {
    if (effectivePeriod === "all" || effectivePeriod === "latest") return txsWithBalance;
    return txsWithBalance.filter((tx) => periodKey(tx.date) === effectivePeriod);
  }, [txsWithBalance, effectivePeriod]);

  const summary = useMemo(() => {
    const credits = filteredTxs.filter((t) => t.amount >= 0).reduce((s, t) => s + t.amount, 0);
    const debits = filteredTxs.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
    let periodOpening: number;
    let periodClosing: number;

    if (effectivePeriod === "all" || effectivePeriod === "latest") {
      periodOpening = openingBalance;
      periodClosing = selectedAcct?.balance ?? 0;
    } else {
      const firstIdx = txsWithBalance.findIndex((tx) => periodKey(tx.date) === effectivePeriod);
      periodOpening = firstIdx > 0 ? txsWithBalance[firstIdx - 1].runningBalance : openingBalance;
      const lastInPeriod = txsWithBalance.filter((tx) => periodKey(tx.date) === effectivePeriod);
      periodClosing = lastInPeriod.length > 0 ? lastInPeriod[lastInPeriod.length - 1].runningBalance : periodOpening;
    }
    const nbOperations = filteredTxs.length;
    return { credits, debits, periodOpening, periodClosing, nbOperations };
  }, [filteredTxs, effectivePeriod, txsWithBalance, openingBalance, selectedAcct?.balance]);

  function getPeriodLabel(key: string) {
    if (key === "all" || key === "latest") return "Historique complet";
    const [y, m] = key.split("-");
    return `${MONTHS_FR[Number(m) - 1]} ${y}`;
  }

  function getPeriodDates(key: string) {
    if (key === "all" || key === "latest") return { start: "Ouverture", end: "Ce jour" };
    const [y, m] = key.split("-");
    const month = Number(m);
    const year = Number(y);
    const lastDay = new Date(year, month, 0).getDate();
    return {
      start: `01/${String(month).padStart(2, "0")}/${year}`,
      end: `${lastDay}/${String(month).padStart(2, "0")}/${year}`,
    };
  }

  function getStatementRef(key: string) {
    const last4 = selectedAcct?.iban.replace(/\s/g, "").slice(-4) || "0000";
    if (key === "all" || key === "latest") return `REL-HIST-${last4}`;
    return `REL-${key.replace("-", "")}-${last4}`;
  }

  // ==================== PDF Generation ====================
  const downloadPDF = () => {
    const doc = new jsPDF();
    const w = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const dateEdition = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    const ref = getStatementRef(effectivePeriod);
    const { start, end } = getPeriodDates(effectivePeriod);
    const ml = 18;
    const mr = w - 18;

    function drawHeader() {
      doc.setFillColor(0, 31, 66);
      doc.rect(0, 0, w, 30, "F");
      doc.setFillColor(197, 164, 78);
      doc.rect(0, 30, w, 1, "F");

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text("CaixaBank Luxembourg S.A.", ml, 12);
      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.text("Banque Privée — Établissement de crédit agréé CSSF", ml, 18);
      doc.setFontSize(7);
      doc.text("14, Boulevard Royal — L-2449 Luxembourg", ml, 23);

      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      doc.text("RELEVÉ DE COMPTE", mr, 12, { align: "right" });
      doc.setFontSize(7.5);
      doc.setFont("helvetica", "normal");
      doc.text(`Réf. ${ref}`, mr, 18, { align: "right" });
      doc.text(`Édité le ${dateEdition}`, mr, 23, { align: "right" });
    }

    function drawFooter(pageNum: number, totalPgs: number) {
      const fy = H - 12;
      doc.setDrawColor(197, 164, 78);
      doc.setLineWidth(0.3);
      doc.line(ml, fy - 4, mr, fy - 4);
      doc.setTextColor(140, 140, 140);
      doc.setFontSize(6);
      doc.setFont("helvetica", "normal");
      doc.text("CaixaBank Luxembourg S.A. — R.C.S. Luxembourg B-6307 — Établissement de crédit agréé par la CSSF — Membre du FGDL", w / 2, fy, { align: "center" });
      doc.text("Ce document est un relevé de compte à caractère informatif. En cas de réclamation, veuillez contacter votre conseiller dédié.", w / 2, fy + 3.5, { align: "center" });
      doc.setFontSize(6.5);
      doc.setFont("helvetica", "bold");
      doc.text(`${pageNum} / ${totalPgs}`, mr, fy + 3.5, { align: "right" });
    }

    drawHeader();
    let y = 38;

    // Client info block
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(150, 150, 150);
    doc.text("TITULAIRE", ml, y);
    doc.text("COMPTE", 115, y);
    y += 5;

    doc.setFont("helvetica", "bold");
    doc.setTextColor(0, 31, 66);
    doc.setFontSize(9);
    doc.text(clientName, ml, y);
    doc.text(selectedAcct?.label || "", 115, y);
    y += 4.5;

    doc.setFont("helvetica", "normal");
    doc.setTextColor(80, 80, 80);
    doc.setFontSize(7.5);
    doc.text(`N° client : ${clientNumber}`, ml, y);
    doc.text(`IBAN : ${fmtIBAN(selectedAcct?.iban || "")}`, 115, y);
    y += 4;
    if (clientAddress) { doc.text(clientAddress, ml, y); }
    doc.text("BIC : CABORLULLUX", 115, y);
    y += 4;
    doc.text("Devise : EUR", 115, y);
    y += 7;

    // Separator
    doc.setDrawColor(220, 220, 220);
    doc.setLineWidth(0.2);
    doc.line(ml, y, mr, y);
    y += 5;

    // Period bar
    doc.setFillColor(248, 246, 240);
    doc.roundedRect(ml, y - 3, mr - ml, 10, 1.5, 1.5, "F");
    doc.setDrawColor(230, 225, 210);
    doc.setLineWidth(0.3);
    doc.roundedRect(ml, y - 3, mr - ml, 10, 1.5, 1.5, "S");
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(0, 31, 66);
    doc.text(`Période : ${start} — ${end}`, ml + 4, y + 3);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 100, 100);
    doc.text(`${filteredTxs.length} opération${filteredTxs.length !== 1 ? "s" : ""}`, mr - 4, y + 3, { align: "right" });
    y += 13;

    // Opening balance
    doc.setFillColor(0, 31, 66);
    doc.roundedRect(ml, y - 4, mr - ml, 9, 1.5, 1.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text("SOLDE D'OUVERTURE", ml + 4, y + 1.5);
    doc.text(`${fmtSigned(summary.periodOpening)} EUR`, mr - 4, y + 1.5, { align: "right" });
    y += 12;

    // Table header
    const colDate = ml + 2;
    const colDesc = ml + 25;
    const colDebit = mr - 60;
    const colCredit = mr - 32;
    const colSolde = mr - 2;

    function drawTableHeader(yy: number) {
      doc.setFillColor(243, 243, 247);
      doc.rect(ml, yy - 4, mr - ml, 7, "F");
      doc.setFontSize(6.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(110, 110, 110);
      doc.text("DATE", colDate, yy);
      doc.text("LIBELLÉ DE L'OPÉRATION", colDesc, yy);
      doc.text("DÉBIT", colDebit, yy, { align: "right" });
      doc.text("CRÉDIT", colCredit, yy, { align: "right" });
      doc.text("SOLDE", colSolde, yy, { align: "right" });
      return yy + 5;
    }

    y = drawTableHeader(y);

    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    let rowIdx = 0;

    for (const tx of filteredTxs) {
      if (y > H - 40) {
        doc.addPage();
        drawHeader();
        y = 38;
        y = drawTableHeader(y);
      }

      if (rowIdx % 2 === 1) {
        doc.setFillColor(250, 250, 252);
        doc.rect(ml, y - 3.5, mr - ml, 5.5, "F");
      }

      doc.setDrawColor(240, 240, 240);
      doc.line(ml, y + 2, mr, y + 2);

      doc.setTextColor(80, 80, 80);
      doc.text(tx.date, colDate, y);

      const maxDescLen = 55;
      const desc = tx.description.length > maxDescLen ? tx.description.slice(0, maxDescLen - 2) + "..." : tx.description;
      doc.setTextColor(40, 40, 40);
      doc.text(desc, colDesc, y);

      if (tx.amount < 0) {
        doc.setTextColor(180, 30, 30);
        doc.text(fmtAmt(tx.amount), colDebit, y, { align: "right" });
      } else {
        doc.setTextColor(13, 110, 50);
        doc.text(fmtAmt(tx.amount), colCredit, y, { align: "right" });
      }

      doc.setTextColor(0, 31, 66);
      doc.setFont("helvetica", "bold");
      doc.text(fmtAmt(tx.runningBalance), colSolde, y, { align: "right" });
      doc.setFont("helvetica", "normal");

      y += 5.5;
      rowIdx++;
    }

    if (filteredTxs.length === 0) {
      doc.setTextColor(160, 160, 160);
      doc.setFontSize(8);
      doc.text("Aucune opération sur cette période", w / 2, y + 8, { align: "center" });
      y += 20;
    }

    y += 4;
    if (y > H - 50) { doc.addPage(); drawHeader(); y = 38; }

    // Closing balance
    doc.setFillColor(0, 31, 66);
    doc.roundedRect(ml, y - 4, mr - ml, 9, 1.5, 1.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text("SOLDE DE CLÔTURE", ml + 4, y + 1.5);
    doc.text(`${fmtSigned(summary.periodClosing)} EUR`, mr - 4, y + 1.5, { align: "right" });
    y += 14;

    // Summary box
    doc.setFillColor(248, 246, 240);
    doc.roundedRect(ml, y - 4, mr - ml, 18, 2, 2, "F");
    doc.setDrawColor(230, 225, 210);
    doc.roundedRect(ml, y - 4, mr - ml, 18, 2, 2, "S");

    doc.setFontSize(7);
    doc.setTextColor(100, 100, 100);
    doc.setFont("helvetica", "normal");
    doc.text("Total mouvements créditeurs", ml + 4, y + 2);
    doc.text("Total mouvements débiteurs", ml + 4, y + 9);

    doc.setFont("helvetica", "bold");
    doc.setTextColor(13, 110, 50);
    doc.text(`+${fmtAmt(summary.credits)} EUR`, ml + 68, y + 2);
    doc.setTextColor(180, 30, 30);
    doc.text(`-${fmtAmt(summary.debits)} EUR`, ml + 68, y + 9);

    doc.setTextColor(100, 100, 100);
    doc.setFont("helvetica", "normal");
    doc.text("Nombre d'opérations", mr - 55, y + 2);
    doc.text("Variation nette", mr - 55, y + 9);

    doc.setFont("helvetica", "bold");
    doc.setTextColor(0, 31, 66);
    doc.text(String(summary.nbOperations), mr - 4, y + 2, { align: "right" });
    const netVariation = summary.credits - summary.debits;
    doc.setTextColor(netVariation >= 0 ? 13 : 180, netVariation >= 0 ? 110 : 30, netVariation >= 0 ? 50 : 30);
    doc.text(`${netVariation >= 0 ? "+" : ""}${fmtSigned(netVariation)} EUR`, mr - 4, y + 9, { align: "right" });

    // Add footers to all pages
    const totalPages = doc.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      drawFooter(p, totalPages);
    }

    doc.save(`Releve_${ref}_${(selectedAcct?.label || "compte").replace(/\s/g, "_")}.pdf`);
    notify("Relevé PDF téléchargé avec succès");
  };

  // ==================== CSV Export ====================
  const exportCSV = () => {
    const header = "Date;Libellé;Débit (EUR);Crédit (EUR);Solde (EUR)\n";
    const rows = filteredTxs.map((tx) => {
      const debit = tx.amount < 0 ? fmtAmt(tx.amount) : "";
      const credit = tx.amount >= 0 ? fmtAmt(tx.amount) : "";
      return `${tx.date};${tx.description.replace(/;/g, ",")};${debit};${credit};${fmtAmt(tx.runningBalance)}`;
    }).join("\n");
    const blob = new Blob(["﻿" + header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Releve_${getStatementRef(effectivePeriod)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ==================== Render ====================
  return (
    <div className="max-w-5xl mx-auto">
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-[#001f42] text-white px-5 py-3 rounded-lg shadow-xl text-sm font-medium flex items-center gap-2">
          <svg width="16" height="16" fill="none" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5"/><path d="M6 8l1.5 1.5L10 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          {toast}
        </div>
      )}

      {/* Premium header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-1 h-6 bg-[#c5a44e] rounded-full" />
          <h1 className="text-2xl font-bold text-gray-900">Relevés de compte</h1>
        </div>
        <p className="text-sm text-gray-500 ml-[19px]">Consultez et téléchargez vos relevés mensuels</p>
      </div>

      {/* Account & Period selectors */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="flex-1">
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Compte</label>
          <select
            value={selectedAcctId}
            onChange={(e) => { setSelectedAcctId(Number(e.target.value)); setSelectedPeriod("latest"); }}
            className="w-full border border-gray-200 rounded-lg px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#001f42]/20 focus:border-[#001f42] transition-colors"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
        </div>
        <div className="sm:w-72">
          <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">Période</label>
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#001f42]/20 focus:border-[#001f42] transition-colors"
          >
            <option value="all">Historique complet</option>
            {[...periods].reverse().map((p) => (
              <option key={p} value={p}>{getPeriodLabel(p)}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6" style={{ fontVariantNumeric: "tabular-nums" }}>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Solde d&apos;ouverture</p>
          <p className="text-[17px] font-bold text-gray-900 mt-1.5">{fmtAmt(summary.periodOpening)} <span className="text-xs font-normal text-gray-400">EUR</span></p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Mouvements créditeurs</p>
          <p className="text-[17px] font-bold text-green-700 mt-1.5">+{fmtAmt(summary.credits)} <span className="text-xs font-normal text-gray-400">EUR</span></p>
          <p className="text-[10px] text-gray-400 mt-0.5">{filteredTxs.filter(t => t.amount >= 0).length} opération{filteredTxs.filter(t => t.amount >= 0).length !== 1 ? "s" : ""}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Mouvements débiteurs</p>
          <p className="text-[17px] font-bold text-red-700 mt-1.5">-{fmtAmt(summary.debits)} <span className="text-xs font-normal text-gray-400">EUR</span></p>
          <p className="text-[10px] text-gray-400 mt-0.5">{filteredTxs.filter(t => t.amount < 0).length} opération{filteredTxs.filter(t => t.amount < 0).length !== 1 ? "s" : ""}</p>
        </div>
        <div className="bg-[#001f42] rounded-xl p-4">
          <p className="text-[10px] font-bold text-white/50 uppercase tracking-widest">Solde de clôture</p>
          <p className="text-[17px] font-bold text-white mt-1.5">{fmtAmt(summary.periodClosing)} <span className="text-xs font-normal text-white/50">EUR</span></p>
        </div>
      </div>

      {/* Statement info bar + download buttons */}
      <div className="bg-gradient-to-r from-[#faf8f2] to-[#f5f3ec] border border-[#e8e2d0] rounded-xl px-4 py-3 mb-6">
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-gray-600 mb-3">
          <div>
            <span className="font-bold text-gray-800">N° Relevé</span>
            <p className="font-mono text-[11px] text-[#001f42]">{getStatementRef(effectivePeriod)}</p>
          </div>
          <div>
            <span className="font-bold text-gray-800">Période</span>
            <p>{getPeriodDates(effectivePeriod).start} — {getPeriodDates(effectivePeriod).end}</p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <span className="font-bold text-gray-800">IBAN</span>
            <p className="font-mono text-[11px] break-all">{fmtIBAN(selectedAcct?.iban || "")}</p>
          </div>
          <div>
            <span className="font-bold text-gray-800">BIC</span>
            <p className="font-mono text-[11px]">CABORLULLUX</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={downloadPDF} className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#001f42] text-white text-xs font-bold hover:bg-[#002d5e] transition-colors shadow-sm">
            <svg width="14" height="14" fill="none" viewBox="0 0 14 14"><path d="M7 2v8M4 7l3 3 3-3M2 12h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            PDF
          </button>
          <button onClick={exportCSV} className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-white border border-gray-300 text-gray-700 text-xs font-bold hover:bg-gray-50 transition-colors shadow-sm">
            <svg width="14" height="14" fill="none" viewBox="0 0 14 14"><path d="M7 2v8M4 7l3 3 3-3M2 12h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            CSV
          </button>
        </div>
      </div>

      {/* Transactions */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm" style={{ fontVariantNumeric: "tabular-nums" }}>

        {/* Mobile: card layout */}
        <div className="md:hidden">
          <div className="bg-[#f5f3ec] border-b-2 border-[#c5a44e] px-4 py-2.5 flex justify-between items-center">
            <span className="text-xs font-bold text-[#001f42]">Solde d&apos;ouverture</span>
            <span className="text-sm font-bold text-[#001f42]">{fmtAmt(summary.periodOpening)} EUR</span>
          </div>
          <div className="divide-y divide-gray-100">
            {filteredTxs.map((tx, i) => (
              <div key={i} className="px-4 py-3 flex items-center gap-3">
                <div className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${tx.amount >= 0 ? "bg-green-50" : "bg-red-50"}`}>
                  <svg width="14" height="14" fill="none" viewBox="0 0 14 14" stroke={tx.amount >= 0 ? "#15803d" : "#b91c1c"} strokeWidth="2" strokeLinecap="round">
                    {tx.amount >= 0 ? <path d="M7 11V3M4 6l3-3 3 3" /> : <path d="M7 3v8M4 8l3 3 3-3" />}
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{tx.description}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{tx.date}</p>
                </div>
                <p className={`text-sm font-bold shrink-0 ${tx.amount >= 0 ? "text-green-700" : "text-red-700"}`}>
                  {tx.amount >= 0 ? "+" : "-"}{fmtAmt(tx.amount)}
                </p>
              </div>
            ))}
            {filteredTxs.length === 0 && (
              <div className="px-4 py-12 text-center text-gray-400 text-sm">Aucune opération sur cette période</div>
            )}
          </div>
          <div className="bg-[#001f42] border-t-2 border-[#c5a44e] px-4 py-2.5 flex justify-between items-center">
            <span className="text-xs font-bold text-white">Solde de clôture</span>
            <span className="text-sm font-bold text-white">{fmtAmt(summary.periodClosing)} EUR</span>
          </div>
        </div>

        {/* Desktop: table layout */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#001f42]">
                <th className="text-left px-4 py-2.5 text-[11px] font-bold text-white uppercase tracking-wider w-[90px]">Date</th>
                <th className="text-left px-4 py-2.5 text-[11px] font-bold text-white uppercase tracking-wider">Description</th>
                <th className="text-right px-4 py-2.5 text-[11px] font-bold text-white uppercase tracking-wider w-[110px]">Débit</th>
                <th className="text-right px-4 py-2.5 text-[11px] font-bold text-white uppercase tracking-wider w-[110px]">Crédit</th>
                <th className="text-right px-4 py-2.5 text-[11px] font-bold text-white uppercase tracking-wider w-[120px]">Solde</th>
              </tr>
            </thead>
            <tbody className="text-[13px]">
              <tr className="bg-[#f5f3ec] border-b-2 border-[#c5a44e]">
                <td className="px-4 py-2 text-[#6b5e45] font-medium">{getPeriodDates(effectivePeriod).start}</td>
                <td className="px-4 py-2 font-bold text-[#001f42]">Solde d&apos;ouverture</td>
                <td className="px-4 py-2" />
                <td className="px-4 py-2" />
                <td className="px-4 py-2 text-right font-bold text-[#001f42]">{fmtAmt(summary.periodOpening)}</td>
              </tr>
              {filteredTxs.map((tx, i) => (
                <tr key={i} className={`border-b border-gray-200 hover:bg-blue-50/40 ${i % 2 === 0 ? "bg-white" : "bg-gray-50/60"}`}>
                  <td className="px-4 py-[7px] text-gray-600 whitespace-nowrap">{tx.date}</td>
                  <td className="px-4 py-[7px] text-gray-900">{tx.description}</td>
                  <td className="px-4 py-[7px] text-right font-medium text-red-700">{tx.amount < 0 ? fmtAmt(tx.amount) : ""}</td>
                  <td className="px-4 py-[7px] text-right font-medium text-green-700">{tx.amount >= 0 ? fmtAmt(tx.amount) : ""}</td>
                  <td className="px-4 py-[7px] text-right font-semibold text-gray-800">{fmtAmt(tx.runningBalance)}</td>
                </tr>
              ))}
              {filteredTxs.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-12 text-center text-gray-400 text-sm">Aucune opération sur cette période</td></tr>
              )}
              <tr className="bg-[#001f42] border-t-2 border-[#c5a44e]">
                <td className="px-4 py-2.5 text-white/60 font-medium">{getPeriodDates(effectivePeriod).end}</td>
                <td className="px-4 py-2.5 font-bold text-white">Solde de clôture</td>
                <td className="px-4 py-2.5" />
                <td className="px-4 py-2.5" />
                <td className="px-4 py-2.5 text-right font-bold text-white text-[14px]">{fmtAmt(summary.periodClosing)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer */}
      <div className="mt-6 text-center space-y-1">
        <p className="text-[10px] text-gray-400">CaixaBank Luxembourg S.A. — Établissement de crédit agréé par la Commission de Surveillance du Secteur Financier (CSSF)</p>
        <p className="text-[10px] text-gray-400">14, Boulevard Royal — L-2449 Luxembourg — Membre du Fonds de Garantie des Dépôts Luxembourg (FGDL)</p>
      </div>
    </div>
  );
}
