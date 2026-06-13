/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { Sparkles, Hammer, Check, ArrowRight, HardHat, Info, Cpu } from "lucide-react";

interface ModeSelectorDialogProps {
  isOpen: boolean;
  onClose: () => void;
  selectedMode: "beginner" | "expert" | null;
  onSelectMode: (mode: "beginner" | "expert") => void;
}

export default function ModeSelectorDialog({
  isOpen,
  onClose,
  selectedMode,
  onSelectMode
}: ModeSelectorDialogProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-[#000000]/90 backdrop-blur-md z-[9999] flex items-center justify-center p-4">
      <div className="bg-[#1c1c1e] border border-[#2d2d30] rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden font-sans text-white flex flex-col my-8 animate-in zoom-in-95 duration-200">
        
        {/* Header Block */}
        <div className="p-6 text-center space-y-2 border-b border-[#2d2d30] bg-gradient-to-r from-zinc-900 to-zinc-950/60 pb-8 relative">
          <div className="mx-auto w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400 mb-2 select-none shadow-lg">
            <Cpu className="w-6 h-6 animate-pulse" />
          </div>
          
          <h3 className="text-base font-black font-mono tracking-wider uppercase text-gray-100">
            CHOOSE WORKSPACE DESIGN ROUTE
          </h3>
          <p className="text-[11px] text-zinc-400 font-medium max-w-sm mx-auto leading-relaxed">
            Configure how you wish to process building blueprints. You can switch between these routes in the workspace header at any time.
          </p>
        </div>

        {/* Binary Choices Row */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          
          {/* Beginner Mode Block */}
          <div 
            onClick={() => {
              onSelectMode("beginner");
              onClose();
            }}
            className={`p-5 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between space-y-4 hover:scale-[101%] ${
              selectedMode === "beginner"
                ? "bg-blue-950/20 border-blue-500/60 ring-1 ring-blue-500/50"
                : "bg-[#252528]/30 border-zinc-850 hover:bg-[#252528]/80 hover:border-zinc-700"
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="p-1 px-2.5 rounded bg-blue-500/10 text-blue-300 font-mono text-[9px] font-black uppercase tracking-wider border border-blue-500/20">
                  AUTO COREN LAYOUT
                </span>
                
                {selectedMode === "beginner" && (
                  <div className="w-5 h-5 rounded-full bg-blue-500 text-white flex items-center justify-center">
                    <Check className="w-3 h-3" />
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <h4 className="text-sm font-black font-mono uppercase text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-blue-400" /> Beginner Route
                </h4>
                <p className="text-[10.5px] text-zinc-400 leading-relaxed">
                  Ideal for rapid development, homeowners, contractors, or builders looking for automated checks.
                </p>
              </div>

              {/* Core Features list */}
              <div className="space-y-1.5 pt-1 text-[10px] text-zinc-500 font-mono">
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-blue-400" />
                  <span>Upload standard DXF General Arrangement blueprints</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-blue-400" />
                  <span>Auto-interprets column centers & span lines</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-blue-400" />
                  <span>Auto-generates optimal member sizes seamlessly</span>
                </div>
              </div>
            </div>

            <button className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white font-mono font-bold rounded-lg text-[10px] uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer">
              Launch Auto-GA Parser <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Expert Mode Block */}
          <div 
            onClick={() => {
              onSelectMode("expert");
              onClose();
            }}
            className={`p-5 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between space-y-4 hover:scale-[101%] ${
              selectedMode === "expert"
                ? "bg-zinc-900 border-yellow-500/60 ring-1 ring-yellow-500/50"
                : "bg-[#252528]/30 border-zinc-850 hover:bg-[#252528]/80 hover:border-zinc-700"
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="p-1 px-2.5 rounded bg-amber-500/10 text-amber-300 font-mono text-[9px] font-black uppercase tracking-wider border border-amber-500/20">
                  MANUAL CAD DESK
                </span>
                
                {selectedMode === "expert" && (
                  <div className="w-5 h-5 rounded-full bg-amber-500 text-black flex items-center justify-center">
                    <Check className="w-3 h-3" />
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <h4 className="text-sm font-black font-mono uppercase text-white flex items-center gap-1.5">
                  <HardHat className="w-4 h-4 text-amber-400" /> Expert Route
                </h4>
                <p className="text-[10.5px] text-zinc-400 leading-relaxed">
                  Ideal for COREN Registered structural designers, NSE consulting reviews, and manual CAD detailers.
                </p>
              </div>

              {/* Core Features list */}
              <div className="space-y-1.5 pt-1 text-[10px] text-zinc-500 font-mono">
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-amber-400" />
                  <span>Complete structural workspace with CAD grid layout board</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-amber-400" />
                  <span>Manual addition of custom dimensions & concrete offsets</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-amber-400" />
                  <span>Detailed property inspector & live connectivity audit logs</span>
                </div>
              </div>
            </div>

            <button className="w-full py-2 bg-amber-600 hover:bg-[#d97706] text-black font-mono font-bold rounded-lg text-[10px] uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer">
              Launch Pro CAD Board <ArrowRight className="w-3 h-3" />
            </button>
          </div>

        </div>

        {/* Footer info box */}
        <div className="bg-[#141416] p-4 border-t border-[#2d2d30] flex items-center justify-between text-[10.5px] font-mono text-zinc-500 select-none px-6">
          <div className="flex items-center gap-1">
            <Info className="w-3.5 h-3.5 text-blue-400" />
            <span>Switch routes cleanly via the top toolbar later</span>
          </div>
          {selectedMode && (
            <button 
              onClick={onClose}
              className="px-3 py-1 hover:bg-zinc-800 text-zinc-300 hover:text-white rounded border border-zinc-800 transition-colors cursor-pointer"
            >
              SKIP
            </button>
          )}
        </div>

      </div>
    </div>
  );
}
