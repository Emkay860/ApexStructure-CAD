/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { Project } from "../types";
import { generateBOQ, calculateMaterialBreakdown } from "../utils/boq";
import { Download, FileSpreadsheet, Layers, Coins, ClipboardList } from "lucide-react";

interface BOQTableProps {
  project: Project;
}

export default function BOQTable({ project }: BOQTableProps) {
  const boqItems = generateBOQ(project);
  const materialSched = calculateMaterialBreakdown(project);

  // Grand Total Cost
  const totalProjectCost = boqItems.reduce((acc, curr) => acc + curr.amount, 0);

  // Group BOQ items by Division/Section
  const divisionsMap: { [divName: string]: any[] } = {};
  boqItems.forEach(item => {
    if (!divisionsMap[item.division]) {
      divisionsMap[item.division] = [];
    }
    divisionsMap[item.division].push(item);
  });

  // Export to standard CSV document
  const handleExportCSV = () => {
    let csvContent = "";
    csvContent += `BILL OF QUANTITIES (BOQ),,,,\n`;
    csvContent += `PROJECT: ,${project.name || "UNNAMED BUILDING"}\n`;
    csvContent += `DEVELOPER / CLIENT: ,${project.client || "PRIVATE INVESTOR"}\n`;
    csvContent += `LOCATION: ,${project.location || "LAGOS, NIGERIA"}\n`;
    csvContent += `CURRENCY: ,NGN (NGN)\n\n`;
    
    csvContent += `Description,Unit,Quantity,Rate (NGN),Amount (NGN)\n`;

    Object.keys(divisionsMap).forEach(divName => {
      csvContent += `\n"${divName.toUpperCase()}",,,,\n`;
      divisionsMap[divName].forEach(item => {
        csvContent += `"${item.description.replace(/"/g, '""')}",${item.unit},${item.quantity},${item.rate},${item.amount}\n`;
      });
      const subtotal = divisionsMap[divName].reduce((acc, curr) => acc + curr.amount, 0);
      csvContent += `,,"SUBTOTAL ${divName}",,${subtotal}\n`;
    });

    csvContent += `\n,,GRAND TOTAL EXPENSES,,${totalProjectCost}\n`;

    // Download flow
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${project.name.toLowerCase().replace(/\s+/g, "_")}_boq_report.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6" id="boq_table_root">
      
      {/* 1. Quick Material Supply Shopping List / Quantities Estimation */}
      <div className="bg-[#252526] border border-[#2d2d2d] text-[#cccccc] rounded-xl shadow-lg p-5">
        <h3 className="text-xs uppercase font-mono tracking-wider font-extrabold border-b border-[#3c3c3c] pb-2.5 mb-4 flex items-center gap-2 text-[#3fc1ff]">
          <ClipboardList className="w-4 h-4 shrink-0" /> Local Supplies & Aggregates Procurement List (Estimation)
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          
          <div className="bg-[#1e1e1e] p-3.5 border border-[#3c3c3c] rounded flex flex-col justify-between">
            <span className="text-[#888888] text-[9.5px] uppercase font-mono tracking-wider block font-bold">Portland Cement Pack</span>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl font-bold font-mono text-[#4ade80]">{materialSched.cementBags}</span>
              <span className="text-xs text-[#888888] font-semibold">Bags</span>
            </div>
            <span className="text-[9.5px] text-[#777777] mt-2 block font-mono border-t border-[#2d2d2d] pt-1.5 leading-snug">
              Dangote/BUA 50kg bags based on 1:2:4 structural + blockwork mix recipes.
            </span>
          </div>

          <div className="bg-[#1e1e1e] p-3.5 border border-[#3c3c3c] rounded flex flex-col justify-between">
            <span className="text-[#888888] text-[9.5px] uppercase font-mono tracking-wider block font-bold">Crushed Hard Granite</span>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl font-bold font-mono text-[#facc15]">{materialSched.graniteTons}</span>
              <span className="text-xs text-[#888888] font-semibold">Tons</span>
            </div>
            <span className="text-[9.5px] text-[#777777] mt-2 block font-mono border-t border-[#2d2d2d] pt-1.5 leading-snug">
              3/4" well-graded coarse aggregates. (Approx. {(materialSched.graniteTons / 20).toFixed(1)} 20-ton tipper trucks).
            </span>
          </div>

          <div className="bg-[#1e1e1e] p-3.5 border border-[#3c3c3c] rounded flex flex-col justify-between">
            <span className="text-[#888888] text-[9.5px] uppercase font-mono tracking-wider block font-bold">Sharp River Sand</span>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl font-bold font-mono text-[#3fc1ff]">{materialSched.sandTons}</span>
              <span className="text-xs text-[#888888] font-semibold">Tons</span>
            </div>
            <span className="text-[9.5px] text-[#777777] mt-2 block font-mono border-t border-[#2d2d2d] pt-1.5 leading-snug">
              River sand for concrete mixing, mortar and plaster finishes. ({(materialSched.sandTons / 20).toFixed(1)} tippers).
            </span>
          </div>

          <div className="bg-[#1e1e1e] p-3.5 border border-[#3c3c3c] rounded flex flex-col justify-between">
            <span className="text-[#888888] text-[9.5px] uppercase font-mono tracking-wider block font-bold">Reinforcing Steel Rods</span>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl font-bold font-mono text-[#c084fc]">{materialSched.totalRebarTon.toFixed(2)}</span>
              <span className="text-xs text-[#888888] font-semibold">Tons</span>
            </div>
            <div className="text-[9.5px] text-[#777777] mt-2 block font-mono border-t border-[#2d2d2d] pt-1.5 text-left leading-snug space-y-0.5">
              {materialSched.rebar16mmBundle > 0 && <div>Y16: ~{materialSched.rebar16mmBundle} lengths</div>}
              {materialSched.rebar12mmBundle > 0 && <div>Y12: ~{materialSched.rebar12mmBundle} lengths</div>}
              {materialSched.rebar10mmBundle > 0 && <div>Y10: ~{materialSched.rebar10mmBundle} lengths</div>}
              {materialSched.rebar20mmBundle > 0 && <div>Y20: ~{materialSched.rebar20mmBundle} lengths</div>}
            </div>
          </div>

        </div>
      </div>

      {/* 2. Bill of Quantities breakdown Statement Sheets */}
      <div className="bg-[#252526] rounded-xl border border-[#2d2d2d] overflow-hidden shadow-lg">
        
        {/* BOQ Header */}
        <div className="flex flex-wrap items-center justify-between px-5 py-3.5 bg-[#252526] border-b border-[#2d2d2d] gap-4">
          <div>
            <h3 className="text-xs uppercase font-mono tracking-wider font-extrabold text-white flex items-center gap-1.5">
              📋 Professional Bill of Quantities (NIQS Format)
            </h3>
            <span className="text-[10.5px] text-[#888888] font-mono">
              Project structural quote calculated using the latest local material rates.
            </span>
          </div>
          
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              className="px-3 py-1.5 rounded text-xs font-mono font-bold text-black bg-[#22c55e] hover:bg-[#1eb052] cursor-pointer shadow-md flex items-center gap-1.5 transition-colors"
              id="btn_export_boq"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> EXPORT BOQ REPORT (.CSV)
            </button>
          </div>
        </div>

        {/* Detailed BOQ Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[700px] text-xs font-sans">
            <thead>
              <tr className="bg-[#1e1e1e] border-b border-[#2d2d2d] font-bold uppercase text-[#888888] text-[9.5px] tracking-wider font-mono">
                <th className="px-5 py-2.5 w-[60%]">Description of Item</th>
                <th className="px-4 py-2.5 text-center w-[10%]">Unit</th>
                <th className="px-4 py-2.5 text-right w-[10%]">Quantity</th>
                <th className="px-4 py-2.5 text-right w-[10%]">Rate (₦)</th>
                <th className="px-4 py-2.5 text-right w-[10%]">Amount (₦)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2d2d2d] text-[#cccccc]">
              {Object.keys(divisionsMap).map(divName => {
                const subtotal = divisionsMap[divName].reduce((acc, curr) => acc + curr.amount, 0);
                return (
                  <React.Fragment key={divName}>
                    {/* Section Division Header Row */}
                    <tr className="bg-[#1e1e1e]/60">
                      <td colSpan={5} className="px-5 py-2 font-mono font-extrabold text-white text-[10.5px] uppercase bg-[#1e1e1e] border-y border-[#2d2d2d]">
                        {divName}
                      </td>
                    </tr>

                    {/* Division Items */}
                    {divisionsMap[divName].map(item => (
                      <tr className="hover:bg-[#2d2d2d]/35 transition-colors text-[11px]" key={item.id}>
                        <td className="px-5 py-2.5 text-[#cccccc] leading-snug font-sans font-medium">{item.description}</td>
                        <td className="px-4 py-2.5 text-center text-[#888888] font-bold font-mono">{item.unit}</td>
                        <td className="px-4 py-2.5 text-right font-bold font-mono text-white">{item.quantity.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 3 })}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-[#888888]">₦{item.rate.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-white font-mono">₦{item.amount.toLocaleString()}</td>
                      </tr>
                    ))}

                    {/* Section Division Sub-total Row */}
                    <tr className="bg-[#212122]/30">
                      <td colSpan={4} className="px-5 py-2 font-mono font-bold text-right text-[#888888] uppercase text-[9.5px]">
                        Subtotal for {divName.slice(3, 30)}...
                      </td>
                      <td className="px-4 py-2 text-right font-extrabold text-[#f87171] font-mono text-[11px] underline decoration-double decoration-rose-500/20">
                        ₦{subtotal.toLocaleString()}
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}

              {/* Total Summary Row */}
              <tr className="bg-[#131314] text-white font-black hover:bg-[#131314]/90">
                <td colSpan={4} className="px-5 py-3 font-mono text-right text-[10.5px] uppercase tracking-wider font-extrabold text-[#888888] border-t border-[#2d2d2d]">
                  Total Bill of Quantities Structure Estimate & Markup:
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs font-black text-[#4ade80] border-t border-[#2d2d2d]">
                  ₦{totalProjectCost.toLocaleString()}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Local Sandcrete and Bricklayer Warnings */}
        <div className="p-4 bg-[#231b12] border-t border-[#2d2d2d] flex items-start gap-2 text-[10.5px] text-[#fef08a] font-mono">
          <Coins className="w-4 h-4 shrink-0 mt-0.5 text-[#eab308]" />
          <div className="space-y-0.5 leading-relaxed">
            <strong>⚠️ Site Financial Disclaimer & Inflation Margins:</strong>
            <p className="text-[#cccccc]/80">
              Costs are estimated based on clean volumetric mix quantities (excluding contractor transport margins, diesel generator runs, and localized state union fees "Omo-Onile" permits). It is highly recommended to add a <strong>15% inflation buffer</strong> for materials procured directly on Lagos, Abuja, or remote state construction sites.
            </p>
          </div>
        </div>

      </div>

    </div>
  );
}
