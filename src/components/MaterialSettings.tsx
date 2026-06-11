/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { MaterialProperties, MarketRates } from "../types";
import { Info, HelpCircle } from "lucide-react";

interface MaterialSettingsProps {
  materials: MaterialProperties;
  onUpdateMaterials: (mats: MaterialProperties) => void;
  rates: MarketRates;
  onUpdateRates: (rates: MarketRates) => void;
}

export default function MaterialSettings({
  materials,
  onUpdateMaterials,
  rates,
  onUpdateRates
}: MaterialSettingsProps) {

  const handleMaterialChange = (key: keyof MaterialProperties, val: number) => {
    onUpdateMaterials({
      ...materials,
      [key]: val
    });
  };

  const handleRateChange = (key: keyof MarketRates, val: number) => {
    onUpdateRates({
      ...rates,
      [key]: val
    });
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6" id="material_settings_root">
      
      {/* 1. Structural Codes & Standard Material Properties */}
      <div className="bg-[#252526] rounded-xl border border-[#2d2d2d] p-5 space-y-5 shadow-lg">
        <h3 className="text-xs uppercase font-mono tracking-wider font-extrabold text-white border-b border-[#3c3c3c] pb-2.5 flex items-center gap-2">
          🏗️ Engineering Code Standards (BS 8110)
        </h3>

        <div className="space-y-4">
          
          {/* Concrete Strength Selector */}
          <div className="space-y-2">
            <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">
              Concrete Compressive Strength (fcu / Cube strength)
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleMaterialChange("fcu", 20)}
                className={`p-2.5 border rounded text-xs font-mono font-bold transition-all text-left flex flex-col justify-between cursor-pointer ${
                  materials.fcu === 20 
                    ? "border-[#3fc1ff] bg-[#1e2d3d] text-[#3fc1ff] ring-1 ring-[#3fc1ff]/30" 
                    : "border-[#3c3c3c] bg-[#1e1e1e] text-[#cccccc] hover:bg-[#2d2d2d]"
                }`}
              >
                <span>Grade C20</span>
                <span className="text-[9px] text-[#888888] font-normal mt-1">Mix 1:2:4 (General)</span>
              </button>
              <button
                type="button"
                onClick={() => handleMaterialChange("fcu", 25)}
                className={`p-2.5 border rounded text-xs font-mono font-bold transition-all text-left flex flex-col justify-between cursor-pointer ${
                  materials.fcu === 25 
                    ? "border-[#3fc1ff] bg-[#1e2d3d] text-[#3fc1ff] ring-1 ring-[#3fc1ff]/30" 
                    : "border-[#3c3c3c] bg-[#1e1e1e] text-[#cccccc] hover:bg-[#2d2d2d]"
                }`}
              >
                <span>Grade C25</span>
                <span className="text-[9px] text-[#888888] font-normal mt-1">Mix 1:1.5:3 (Columns)</span>
              </button>
              <button
                type="button"
                onClick={() => handleMaterialChange("fcu", 30)}
                className={`p-2.5 border rounded text-xs font-mono font-bold transition-all text-left flex flex-col justify-between cursor-pointer ${
                  materials.fcu === 30 
                    ? "border-[#3fc1ff] bg-[#1e2d3d] text-[#3fc1ff] ring-1 ring-[#3fc1ff]/30" 
                    : "border-[#3c3c3c] bg-[#1e1e1e] text-[#cccccc] hover:bg-[#2d2d2d]"
                }`}
              >
                <span>Grade C30</span>
                <span className="text-[9px] text-[#888888] font-normal mt-1">Mix 1:1:2 (Heavy duty)</span>
              </button>
            </div>
            <p className="text-[10px] text-[#888888] leading-normal flex items-start gap-1 p-1">
              <Info className="w-3.5 h-3.5 text-[#3fc1ff] shrink-0 mt-0.5" />
              <span>In Nigeria, Grade 20 is the default minimum for slabs/beams, while Grade 25 is recommended for multi-storey columns to withstand building loads safely.</span>
            </p>
          </div>

          {/* Steel characteristic yields */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5 text-xs">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">Main High-Yield Steel Rebar fy (N/mm²)</label>
              <input
                type="number"
                value={materials.fy}
                onChange={(e) => handleMaterialChange("fy", parseInt(e.target.value) || 410)}
                className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] font-mono focus:outline-none transition-all"
              />
              <span className="text-[10px] text-[#777777] block mt-0.5">Standard for high-yield ribbed bars in Nigeria is 410 or 460 N/mm².</span>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">Mild Steel Link/Stirrup fyv (N/mm²)</label>
              <input
                type="number"
                value={materials.fyv}
                onChange={(e) => handleMaterialChange("fyv", parseInt(e.target.value) || 250)}
                className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] focus:border-[#007acc] font-mono focus:outline-none transition-all"
              />
              <span className="text-[10px] text-[#777777] block mt-0.5">Mild steel reinforcement links/stirrups standard is usually 250 N/mm².</span>
            </div>
          </div>

          {/* Concrete Covers */}
          <div className="space-y-2 text-xs">
            <span className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">Concrete Nominal Covers (mm)</span>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[#888888] text-[10px] font-mono">Slabs cover</label>
                <input
                  type="number"
                  value={materials.coverSlab}
                  onChange={(e) => handleMaterialChange("coverSlab", parseInt(e.target.value) || 20)}
                  className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[#888888] text-[10px] font-mono">Beams cover</label>
                <input
                  type="number"
                  value={materials.coverBeam}
                  onChange={(e) => handleMaterialChange("coverBeam", parseInt(e.target.value) || 25)}
                  className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[#888888] text-[10px] font-mono">Columns cover</label>
                <input
                  type="number"
                  value={materials.coverColumn}
                  onChange={(e) => handleMaterialChange("coverColumn", parseInt(e.target.value) || 30)}
                  className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
                />
              </div>
            </div>
            <p className="text-[10px] text-[#777777] italic">Recommended column cover is 30mm-35mm inside Nigeria due to high concrete carbonation and weathering.</p>
          </div>

          {/* Concrete Density & Soil Bearing Capacity */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5 text-xs">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">RC Density (kN/m³)</label>
              <input
                type="number"
                value={materials.concreteDensity}
                onChange={(e) => handleMaterialChange("concreteDensity", parseInt(e.target.value) || 25)}
                className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">Safe Soil Bearing Capacity (kN/m²)</label>
              <input
                type="number"
                value={materials.bearingCapacity ?? 150}
                onChange={(e) => handleMaterialChange("bearingCapacity", parseInt(e.target.value) || 150)}
                className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
              />
            </div>
          </div>

        </div>
      </div>

      {/* 2. Commercial Pricing & Local Market Realities Rates */}
      <div className="bg-[#252526] rounded-xl border border-[#2d2d2d] p-5 space-y-5 shadow-lg">
        <h3 className="text-xs uppercase font-mono tracking-wider font-extrabold text-white border-b border-[#3c3c3c] pb-2.5 flex items-center gap-2">
          💰 Local Nigerian Market Rates (₦ - NGN)
        </h3>

        <div className="space-y-4">
          
          <div className="grid grid-cols-2 gap-4 text-xs">
            {/* Cement price */}
            <div className="space-y-1">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">Cement Bag (50kg NGN)</label>
              <div className="relative">
                <span className="absolute left-2.5 top-1 text-[#888888] font-bold font-mono text-[11px]">₦</span>
                <input
                  type="number"
                  value={rates.cementBagPrice}
                  onChange={(e) => handleRateChange("cementBagPrice", parseInt(e.target.value) || 11000)}
                  className="w-full pl-6 pr-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
                />
              </div>
              <span className="text-[10px] text-[#777777] leading-none block mt-0.5">Dangote / BUA / Lafarge bag.</span>
            </div>

            {/* Reinforcement Steel ton price */}
            <div className="space-y-1">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">High Yield Steel (₦ / Ton)</label>
              <div className="relative">
                <span className="absolute left-2.5 top-1 text-[#888888] font-bold font-mono text-[11px]">₦</span>
                <input
                  type="number"
                  value={rates.steelTonPrice}
                  onChange={(e) => handleRateChange("steelTonPrice", parseInt(e.target.value) || 1200000)}
                  className="w-full pl-6 pr-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
                />
              </div>
              <span className="text-[10px] text-[#777777] leading-none block mt-0.5">Standard high-yield reinforced rods per ton.</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            {/* Hard Granite Aggregates Cost */}
            <div className="space-y-1">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">Crushed Granite gravel (₦ / Ton)</label>
              <div className="relative">
                <span className="absolute left-2.5 top-1 text-[#888888] font-bold font-mono text-[11px]">₦</span>
                <input
                  type="number"
                  value={rates.graniteTonPrice}
                  onChange={(e) => handleRateChange("graniteTonPrice", parseInt(e.target.value) || 19000)}
                  className="w-full pl-6 pr-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
                />
              </div>
              <span className="text-[10px] text-[#777777] block mt-0.5">Roughly 19,000 NGN per ton aggregate supply.</span>
            </div>

            {/* River sand sharp aggregate */}
            <div className="space-y-1">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">Sharp River Sand (₦ / Ton)</label>
              <div className="relative">
                <span className="absolute left-2.5 top-1 text-[#888888] font-bold font-mono text-[11px]">₦</span>
                <input
                  type="number"
                  value={rates.sandTonPrice}
                  onChange={(e) => handleRateChange("sandTonPrice", parseInt(e.target.value) || 6000)}
                  className="w-full pl-6 pr-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
                />
              </div>
              <span className="text-[10px] text-[#777777] block mt-0.5">Coarse plastering / mixing sand.</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            {/* 9 Inch Block unit price */}
            <div className="space-y-1">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">9-inch Block (₦ / Unit)</label>
              <div className="relative">
                <span className="absolute left-2.5 top-1 text-[#888888] font-bold font-mono text-[11px]">₦</span>
                <input
                  type="number"
                  value={rates.block9InchPrice}
                  onChange={(e) => handleRateChange("block9InchPrice", parseInt(e.target.value) || 800)}
                  className="w-full pl-6 pr-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
                />
              </div>
            </div>

            {/* 6 Inch Block unit price */}
            <div className="space-y-1">
              <label className="block text-[10px] uppercase font-mono font-bold text-[#aaaaaa]">6-inch Block (₦ / Unit)</label>
              <div className="relative">
                <span className="absolute left-2.5 top-1 text-[#888888] font-bold font-mono text-[11px]">₦</span>
                <input
                  type="number"
                  value={rates.block6InchPrice}
                  onChange={(e) => handleRateChange("block6InchPrice", parseInt(e.target.value) || 700)}
                  className="w-full pl-6 pr-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] font-mono focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-[10px] uppercase font-mono font-bold pt-4 border-t border-[#3c3c3c]">
            {/* Estimating contractor labor daily budgets */}
            <div>
              <label className="text-[#888888] block mb-1">Concrete Lab/m³</label>
              <input
                type="number"
                value={rates.laborMixingCuM}
                onChange={(e) => handleRateChange("laborMixingCuM", parseInt(e.target.value) || 12000)}
                className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] text-[#4ade80] text-center text-xs focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[#888888] block mb-1">Steel Tie/kg</label>
              <input
                type="number"
                value={rates.laborRebarTyingKg}
                onChange={(e) => handleRateChange("laborRebarTyingKg", parseInt(e.target.value) || 250)}
                className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] text-[#facc15] text-center text-xs focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[#888888] block mb-1">Plank Wood/pc</label>
              <input
                type="number"
                value={rates.formworkTimberPrice}
                onChange={(e) => handleRateChange("formworkTimberPrice", parseInt(e.target.value) || 4500)}
                className="w-full px-2 py-1 bg-[#1e1e1e] border border-[#3c3c3c] rounded text-[#f1f1f1] text-[#c084fc] text-center text-xs focus:outline-none"
              />
            </div>
          </div>

        </div>
      </div>

    </div>
  );
}
