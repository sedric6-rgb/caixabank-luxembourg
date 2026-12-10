"use client";

import { useState, useTransition } from "react";
import jsPDF from "jspdf";
import { createDemandeAction } from "@/lib/actions/demandes";

interface Transaction {
  id: number;
  type: string;
  category: string;
  amount: number;
  balance_after: number;
  description: string;
  counterparty: string;
  executed_at: string;
}

interface AccountActionsProps {
  accountLabel: string;
  accountNumber: string;
  clientName: string;
  balance: number;
  currency: string;
  transactions: Transaction[];
}

function fmtCurrency(n: number, currency = "EUR") {
  const parts = Math.abs(n).toFixed(2).split(".");
  const intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const formatted = (n < 0 ? "-" : "") + intPart + "," + parts[1];
  return `${formatted} ${currency}`;
}

export default function AccountActions({ accountLabel, accountNumber, clientName, balance, currency, transactions }: AccountActionsProps) {
  const [choosing, setChoosing] = useState(false);
  const [toast, setToast] = useState("");
  const [isPending, startTransition] = useTransition();

  function orderChequier(qty: number) {
    setChoosing(false);
    const fd = new FormData();
    fd.set("type", "chequier");
    fd.set("label", `Chequier ${qty} cheques`);
    fd.set("details", `Demande de chequier de ${qty} cheques pour le compte ${accountLabel} (${accountNumber})`);
    startTransition(async () => {
      const res = await createDemandeAction(fd);
      setToast(res.success ? "Demande de chequier envoyee a votre conseiller" : (res.error || "Erreur"));
      setTimeout(() => setToast(""), 4000);
    });
  }

  function downloadRIB() {
    const doc = new jsPDF();
    const w = doc.internal.pageSize.getWidth();

    doc.setFillColor(0, 31, 66);
    doc.rect(0, 0, w, 45, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.setFont("helvetica", "bold");
    doc.text("CaixaBank Luxembourg S.A.", w / 2, 20, { align: "center" });
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text("Banque Privee", w / 2, 28, { align: "center" });

    doc.setFontSize(14);
    doc.text("Releve d'Identite Bancaire (RIB)", w / 2, 38, { align: "center" });

    let y = 60;
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(11);

    const addField = (label: string, value: string) => {
      doc.setFont("helvetica", "bold");
      doc.setTextColor(100, 100, 100);
      doc.text(label, 25, y);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(0, 0, 0);
      doc.text(value, 80, y);
      y += 10;
    };

    doc.setDrawColor(0, 61, 130);
    doc.setLineWidth(0.5);
    doc.line(20, 52, w - 20, 52);

    addField("Titulaire", clientName);
    addField("Compte", accountLabel);
    y += 5;
    addField("IBAN", accountNumber);
    addField("BIC / SWIFT", "CABORLULLUX");
    y += 5;

    doc.line(20, y, w - 20, y);
    y += 12;

    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(100, 100, 100);
    doc.text("Etablissement bancaire", 25, y);
    y += 8;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(60, 60, 60);
    doc.setFontSize(9);
    doc.text("CaixaBank Luxembourg S.A. — Banque Privee", 25, y); y += 6;
    doc.text("6 Av. de la Liberte, 1930 Luxembourg-Gare", 25, y); y += 6;
    doc.text("Grand-Duche de Luxembourg", 25, y); y += 12;

    doc.text("Etablissement de credit agree par la CSSF", 25, y); y += 5;
    doc.text("(Commission de Surveillance du Secteur Financier)", 25, y); y += 5;
    doc.text("Membre du Fonds de Garantie des Depots Luxembourg (FGDL)", 25, y); y += 12;

    doc.setTextColor(150, 150, 150);
    doc.setFontSize(8);
    doc.text(
      `Document genere le ${new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}`,
      w / 2, y, { align: "center" }
    );

    doc.save(`RIB_${accountNumber.replace(/\s/g, "").slice(-8)}_CaixaBank.pdf`);
  }

  function downloadReleve() {
    const doc = new jsPDF();
    const w = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const dateEdition = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    const ref = `REL-${Date.now().toString(36).toUpperCase().slice(-6)}-${accountNumber.replace(/\s/g, "").slice(-4)}`;
    const ml = 18;
    const mr = w - 18;
    const fmtIBAN = (s: string) => s.replace(/\s/g, "").replace(/(.{4})/g, "$1 ").trim();
    const fmtAmt = (n: number) => Math.abs(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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
      doc.text("Ce document est un relevé de compte à caractère informatif.", w / 2, fy + 3.5, { align: "center" });
      doc.setFontSize(6.5);
      doc.setFont("helvetica", "bold");
      doc.text(`${pageNum} / ${totalPgs}`, mr, fy + 3.5, { align: "right" });
    }

    drawHeader();
    let y = 38;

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
    doc.text(accountLabel, 115, y);
    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(80, 80, 80);
    doc.setFontSize(7.5);
    doc.text(`IBAN : ${fmtIBAN(accountNumber)}`, 115, y);
    y += 4;
    doc.text("BIC : CABORLULLUX", 115, y);
    y += 4;
    doc.text(`Devise : ${currency}`, 115, y);
    y += 7;

    doc.setDrawColor(220, 220, 220);
    doc.setLineWidth(0.2);
    doc.line(ml, y, mr, y);
    y += 7;

    doc.setFillColor(0, 31, 66);
    doc.roundedRect(ml, y - 4, mr - ml, 9, 1.5, 1.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text("SOLDE ACTUEL", ml + 4, y + 1.5);
    doc.text(`${fmtCurrency(balance, currency)}`, mr - 4, y + 1.5, { align: "right" });
    y += 12;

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

    let totalDebits = 0;
    let totalCredits = 0;
    let rowIdx = 0;

    for (const tx of transactions) {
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

      const date = new Date(tx.executed_at).toLocaleDateString("fr-FR");
      const desc = tx.description.length > 55 ? tx.description.slice(0, 53) + "..." : tx.description;

      doc.setTextColor(80, 80, 80);
      doc.text(date, colDate, y);
      doc.setTextColor(40, 40, 40);
      doc.text(desc, colDesc, y);

      if (tx.type === "debit") {
        doc.setTextColor(180, 30, 30);
        doc.text(fmtAmt(tx.amount), colDebit, y, { align: "right" });
        totalDebits += tx.amount;
      } else {
        doc.setTextColor(13, 110, 50);
        doc.text(fmtAmt(tx.amount), colCredit, y, { align: "right" });
        totalCredits += tx.amount;
      }

      doc.setTextColor(0, 31, 66);
      doc.setFont("helvetica", "bold");
      doc.text(fmtAmt(tx.balance_after), colSolde, y, { align: "right" });
      doc.setFont("helvetica", "normal");
      y += 5.5;
      rowIdx++;
    }

    if (transactions.length === 0) {
      doc.setTextColor(160, 160, 160);
      doc.setFontSize(8);
      doc.text("Aucune opération sur cette période", w / 2, y + 8, { align: "center" });
      y += 20;
    }

    y += 6;
    if (y > H - 40) { doc.addPage(); drawHeader(); y = 38; }

    doc.setFillColor(248, 246, 240);
    doc.roundedRect(ml, y - 4, mr - ml, 14, 2, 2, "F");
    doc.setDrawColor(230, 225, 210);
    doc.roundedRect(ml, y - 4, mr - ml, 14, 2, 2, "S");
    doc.setFontSize(7);
    doc.setTextColor(100, 100, 100);
    doc.setFont("helvetica", "normal");
    doc.text("Total mouvements créditeurs", ml + 4, y + 2);
    doc.text("Total mouvements débiteurs", ml + 4, y + 9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(13, 110, 50);
    doc.text(`+${fmtAmt(totalCredits)} ${currency}`, ml + 68, y + 2);
    doc.setTextColor(180, 30, 30);
    doc.text(`-${fmtAmt(totalDebits)} ${currency}`, ml + 68, y + 9);

    const totalPages = doc.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      drawFooter(p, totalPages);
    }

    doc.save(`Releve_${ref}_${accountLabel.replace(/\s/g, "_")}.pdf`);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button onClick={downloadRIB} className="text-xs px-4 py-2 rounded-lg bg-blue-50 text-blue-700 font-medium hover:bg-blue-100 transition-colors">
        <span className="flex items-center gap-1.5">
          <svg width="14" height="14" fill="none" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M7 2v8M4 7l3 3 3-3M2 12h10"/></svg>
          Telecharger RIB
        </span>
      </button>
      <button onClick={downloadReleve} className="text-xs px-4 py-2 rounded-lg bg-gray-100 text-gray-700 font-medium hover:bg-gray-200 transition-colors">
        <span className="flex items-center gap-1.5">
          <svg width="14" height="14" fill="none" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M7 2v8M4 7l3 3 3-3M2 12h10"/></svg>
          Releve de compte
        </span>
      </button>
      {choosing ? (
        <span className="flex items-center gap-2 text-xs">
          <span className="text-gray-500">Nombre de cheques :</span>
          <button onClick={() => orderChequier(25)} disabled={isPending} className="px-3 py-2 rounded-lg bg-[#003d82] text-white font-medium hover:bg-[#002a5c] disabled:opacity-50">25</button>
          <button onClick={() => orderChequier(50)} disabled={isPending} className="px-3 py-2 rounded-lg bg-[#003d82] text-white font-medium hover:bg-[#002a5c] disabled:opacity-50">50</button>
          <button onClick={() => setChoosing(false)} disabled={isPending} className="px-2 py-2 text-gray-500 hover:text-gray-700">Annuler</button>
        </span>
      ) : (
        <button onClick={() => setChoosing(true)} className="text-xs px-4 py-2 rounded-lg bg-gray-100 text-gray-700 font-medium hover:bg-gray-200 transition-colors">
          <span className="flex items-center gap-1.5">
            <svg width="14" height="14" fill="none" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M2 4h10v6H2zM2 7h10"/></svg>
            Commander un chequier
          </span>
        </button>
      )}
      {toast && <span className="text-xs text-green-700 font-medium">{toast}</span>}
    </div>
  );
}
