# ApexStructure production-readiness audit and roadmap

**Audit date:** 10 December 2026  
**Product goal:** An engineer-friendly reinforced-concrete building design application for Nigerian practice, with traceable calculations and coordinated drawings.  
**Audit basis:** Repository review (`src/utils/engineering.ts`, `src/types.ts`, `src/App.tsx`, `src/components/BeginnerWorkspace.tsx`, `src/components/DetailingViewer.tsx`, `src/components/ProjectsHub.tsx`) and a browser walkthrough of the deployed app at [apex-structure-cad.vercel.app](https://apex-structure-cad.vercel.app/). The browser walkthrough is exploratory, not a validated engineering benchmark or exhaustive QA run.

> **Engineering boundary:** ApexStructure must not be presented as producing construction-ready or code-compliant designs until its methods, load paths, implementation, and deliverables have been independently validated by qualified structural engineers against applicable standards and project requirements. This roadmap is a product and verification plan, not engineering advice.

## Executive assessment

ApexStructure has useful early product foundations: a browser-based workspace, beginner and expert routes, a grid/member model, starter calculations for concrete members, a project hub, a quantity view, a DXF-related import path, and a drawing-booklet interface. The present implementation is best treated as a **prototype for learning and workflow discovery**. It is not yet comparable in engineering capability or result traceability to mature building-design systems such as Orion or ProtaStructure.

The largest gap is not visual polish. The application currently calculates individual members using simplified assumptions and heuristic load distribution; it does not establish a validated global building analysis whose forces and design results reliably feed every drawing and schedule. The live walkthrough also found failed foundation checks alongside generated foundation sheets with contradictory footing thicknesses. Until calculation provenance, failure handling, and model-to-output coordination are addressed, attractive drawings risk overstating the reliability of the underlying design.

Use Orion and ProtaStructure as **workflow and capability references**, not as a request to copy their proprietary software, interface, drawings, formulas, or documentation. Their publicly described workflows connect building modeling, analysis, member design, review, reporting, quantities, and detailing. ApexStructure should create its own interface and implementation around Nigerian project needs.

## Deficiencies found

Severity describes release risk: **Blocker** means the app must not claim production engineering use; **High** means a dependable professional workflow is materially incomplete; **Medium** means usability, coordination, or operations need work before a broad release.

| Severity | Area | Evidence and deficiency | Production consequence |
|---|---|---|---|
| Blocker | Whole-building analysis | `src/utils/engineering.ts` contains independent beam, slab, column, and footing functions. Beam design documents a simply-supported `wL²/8` / `wL/2` assumption; column loading is assembled from tributary shares and connected-member shares. The code does not demonstrate a validated 3D frame stiffness solver, global equilibrium checks, frame continuity analysis, or end-to-end verification of a building model. | Member results may not represent a building's actual force distribution, continuity, sway, or load path. Clearly label current output as preliminary; do not imply a full structural analysis. |
| Blocker | Code and jurisdiction configuration | The code profile is presented as BS 8110, with hard-coded combinations and method assumptions in calculation functions and drawing text. There is no clear, versioned project design basis that identifies jurisdiction, authority, adopted code/edition, companion loading/geotechnical standards, National Annex or parameter source, and overrides. | Users cannot establish exactly which requirements governed the result or whether those requirements are accepted for the project location. Nigeria's National Building Code is subject to state adoption; applicable rules and submission expectations need to be confirmed per jurisdiction and project. |
| Blocker | Calculation verification and provenance | Results are stored as member `calcResult` values and surfaced in the UI, but calculation output does not appear to carry a complete reproducible record of input snapshot, formula/method revision, code clause, load combination, units, intermediate terms, software version, warnings, and reviewer status. No reference benchmark suite or independent calculation report is evident in the repository. | An engineer cannot efficiently reproduce, audit, or defend a result; changing code may silently change the meaning of an existing project. |
| Blocker | Failed design and drawing issuance | In the live sample run, Project Audit showed 10 failed foundation checks, but the drawing booklet still generated foundation details without a prominent issue/hold state. Footing detail and column sheet displayed different thicknesses (350 mm and 300 mm). Several detail values and notes in `DetailingViewer.tsx` are constants or fallbacks (including grades, cover notes, and default dimensions), rather than an obviously single authoritative design result. | A failed or stale analysis can appear ready for construction, and coordinated documents can disagree. Drawing generation must be blocked or prominently marked until failures are resolved and all sheets share the same approved model revision. |
| High | Load definition and structural scope | Current editable inputs cover a limited gravity-load model. The code indicates simplified slab tributary load allocation and limited load combinations; no complete project-level wind/seismic/horizontal action workflow, robust diaphragm behavior, accidental/torsional effects, staged construction, or full stability verification is demonstrated. | Ordinary design situations and irregular structures can fall outside the represented model. Scope and exclusions are not clear enough at model setup. |
| High | Foundations and geotechnical boundary | Foundation checks use a single soil bearing-capacity property in the project model, while live generated details include generic site-bearing assumptions. The project flow does not establish a reviewed geotechnical report, groundwater/profile inputs, eccentricity/contact checks, settlement, sliding/overturning, punching and one-way shear, or footing type suitability as a coordinated design basis. | A foundation result can look definitive despite missing site-specific information or checks. The app must require explicit geotechnical inputs and disclose every omitted check. |
| High | Rebar detailing and schedules | Drawings include static or fallback text and graphics, and the live booklet had a page/register count inconsistency (8 pages claimed while displayed sheet identifiers ran 05–12). Rebar quantities, bar marks, anchorage, laps, curtailment, cover, congestion, and bend schedules need demonstrable links to final member design data and drawing geometry. | Drawings and quantities are difficult to verify and may not be buildable or internally consistent. |
| High | DXF import and model creation | The beginner import UI includes a parser path and sample presets. During the live test, a tiny sample DXF file produced a full hard-coded model when its filename contained a sample name; this has been fixed on a separate branch in [PR #21](https://github.com/Emkay860/ApexStructure-CAD/pull/21). The parser needs explicit source tracking, units/scale confirmation, layer mapping, invalid-geometry handling, duplicate detection, and a reviewable preview before model mutation. | Imported geometry can be confused with synthetic sample data, silently scaled, duplicated, or misinterpreted. |
| High | Editing and model state | The expert route has a model canvas, but manual member placement was not confirmed in the browser walkthrough. “Load Demo Frame” produced a blank canvas until reload; a fix is proposed in [PR #19](https://github.com/Emkay860/ApexStructure-CAD/pull/19). The app needs reliable create/edit/delete/snap/select/undo/redo interactions and explicit save/dirty/version states. | Engineers cannot trust that edits applied to the model actually persist or correspond to subsequent calculation and drawing runs. |
| Medium | Beginner and expert experience | The two routes exist, but the beginner flow mixes import, interpretation, and structural application without enough staged explanation of assumptions or a clear input-to-result review gate. The expert flow presents a dense CAD-style interface whose core editing operations require clearer affordances, keyboard/mouse guidance, and feedback. | New users can get lost, while experienced users cannot reliably build a model efficiently. |
| Medium | Drawing presentation and accessibility | The booklet preview has a recognizable CAD aesthetic, but print/export was not confirmed in the browser run. Live output contained an old issue date (“MAY, 2022”), fallback content, and a register mismatch. Theme persistence also needs to be verified across screens and print output. | Users may distribute incomplete, inconsistent, or visually degraded documents. |
| Medium | Project durability and collaboration | `ProjectsHub.tsx` persists project data in browser `localStorage`. This is useful for a prototype but does not provide managed backups, account-based access control, reliable multi-device access, audit history, concurrent editing, or server-side recovery. | Browser clearing, device loss, or account changes can lose work; teams cannot govern project revisions and approvals. |
| Medium | Release engineering and support | The README is still the generic AI Studio starter guide. The repository gives little visible guidance for supported workflows, calculation scope, release/version policy, backup/recovery, user support, or a regression/release checklist. | Users and contributors cannot easily understand what is supported or what evidence backs a release. |

## Reference workflow to learn from

ProtaStructure publicly describes a connected structural BIM workflow spanning model authoring, analysis, code-based member design, automated drawings, schedules, and calculation documentation ([ProtaStructure overview](https://protasoftware.com/products/ProtaStructure/), [module and workflow description](https://support.protasoftware.com/portal/en/kb/articles/introduction-to-the-user-interface-of-protastructure-2024)). Public Orion training material describes a similarly useful building-design sequence: model and validate, analyze, review warnings and load comparisons, design members in batch and interactively, inspect diagrams, then generate design reports and reinforcement drawings ([Orion beam design workflow](https://www.thebimcenter.com/2015/07/orion-18-how-to-design-beam.html), [Orion training manual overview](https://www.scribd.com/doc/204226821/Standard-Training-Manual-Csc-Orion)). These materials show useful product patterns; they do not certify current code compliance or define the Nigerian requirements ApexStructure must implement.

Translate these patterns into ApexStructure's own product principles:

1. One coordinated structural model is the source for geometry, loads, analysis, member design, drawings, and quantities.
2. Every run has visible pre-analysis validation, warnings, failures, and a reviewable result summary.
3. Engineers can inspect the calculation path and result diagrams instead of seeing only a pass/fail badge.
4. Batch design and interactive member review are both supported, with the governing case and changed assumptions visible.
5. Drawings, schedules, and reports are generated from a frozen, named model revision and cannot silently diverge.
6. Beginner guidance explains inputs and assumptions; expert tools preserve direct control and speed.

## Nigerian design-basis strategy

Do not treat “Nigerian standards” as a single hard-coded switch. Make the **project design basis explicit and reviewable**:

- Project location and approving authority/state; ask the engineer to confirm applicable local adoption and submission requirements.
- Selected concrete, loading, reinforcement, geotechnical, and detailing standards, each with exact title, part, edition/amendments, and source.
- Explicit status for the National Building Code and any applicable state/municipal rules. The federal National Building Code source states that the provisions apply subject to adoption by states ([Federal Ministry of Housing and Urban Development copy](https://fmhud.gov.ng/themes/front_end_themes_01/images/download/25080529456.pdf)); confirm the relevant authority for each project.
- Nigerian material and construction assumptions as editable, sourced inputs—not hidden constants—including concrete strengths, reinforcing-bar grades/diameters, sandcrete/block wall loads, cover/exposure, units, and local rate data.
- Site-specific geotechnical data with source document, date, groundwater, soil profile, bearing parameters, settlement parameters, and engineer approval. Missing or assumed data must be unmistakably marked.
- Load definitions and combinations with source clause, factors, labels, and a visible matrix of included/excluded actions. Do not label a profile “Nigerian compliant” until it has been formally specified and validated by local engineers and the relevant authority's requirements.
- Versioned rule profiles. Each saved result records its exact profile version; changing a profile creates a new analysis state rather than rewriting historical results.

The publicly available federal code text includes structural/geotechnical requirements and references BS 8110 for footing design, but local adoption and project-specific authority requirements must be confirmed ([National Building Code, Federal Ministry of Housing and Urban Development](https://fmhud.gov.ng/themes/front_end_themes_01/images/download/25080529456.pdf)). The Standards Organisation of Nigeria library is a starting point for checking national standard listings, titles, and editions ([SON civil/building standards catalogue](https://www.son.gov.ng/library/?g=civil&s=2&t=groups-opac)). Use licensed, authoritative copies for clause implementation and have the design basis reviewed by Nigerian structural engineers.

## Production-readiness plan

Deliver each phase in small, reviewable changes. Do not start with cosmetic redesign or expand to more structure types before calculation boundaries and verification are clear.

### Phase 0 — Define safe product scope and governance

**Deliverables**

- Name the initial supported scope, such as regular low-rise reinforced-concrete buildings, with a list of supported and explicitly unsupported features.
- Write a design-basis specification for each initial jurisdiction/profile: code references, editions, actions, combinations, materials, detailing rules, assumptions, and required engineer inputs.
- Create a calculation-method register linking each result to equations, clause references, applicability limits, unit conventions, and an approving reviewer.
- Set release language: prototype/preliminary until a verification gate is passed; distinguish calculation assistance from engineer approval and statutory sign-off.
- Appoint a Nigerian structural-engineering reviewer group and a geotechnical reviewer for foundation workflows.

**Exit gate:** Every calculation and output claim is scoped, owned, referenced, and assigned a validation method. No ambiguous “compliant” label remains.

### Phase 1 — Build the calculation verification base

**Deliverables**

- Create a versioned computational core separated from the UI, with unit-safe quantities and validated input ranges.
- Define immutable input snapshots and result records containing software build, method/profile version, assumptions, combinations, intermediate values, warnings, pass/fail checks, and timestamps.
- Build benchmark problems for each supported element and action from independently checked hand calculations, licensed code examples, and peer-reviewed reference models.
- Add unit, property, boundary, regression, and metamorphic tests. Include unit conversion, zero/negative dimensions, missing data, eccentric loading, unsupported cases, and pass/fail boundary values.
- Verify equilibrium and load reconciliation at floor and building levels; add comparison reports for applied loads and analysis reactions.
- Maintain an engineering-reviewed benchmark ledger with input files, expected outputs, tolerances, reviewer identity, and change history.

**Exit gate:** Independent engineers can reproduce benchmark results; every supported result has defined tolerance and regression coverage. Unsupported cases fail explicitly instead of returning plausible-looking design values.

### Phase 2 — Implement a validated global analysis workflow

**Deliverables**

- Define a physical model and a separate analytical model with a visible mapping between them.
- Implement or integrate a documented, validated solver for supported frame/floor behavior; state member end conditions, diaphragm assumptions, stiffness modifiers, offsets, releases, supports, and meshing rules.
- Provide load cases, combinations, load paths, and clearly scoped gravity and lateral analysis workflows before broadening the design-code library.
- Add pre-run model checks for disconnected members, duplicate/overlapping members, invalid spans, missing supports, level mismatches, unsupported geometry, unbalanced loads, and inconsistent units.
- Present deformed shapes, reactions, axial force, shear and moment diagrams, floor displacement/drift, controlling combinations, warnings, and equilibrium reports.
- Keep the model editable while retaining named analysis snapshots; mark results stale as soon as an input changes.

**Exit gate:** Benchmark frames and buildings match trusted reference solutions within reviewed tolerances, and the application identifies all deliberately introduced model errors.

### Phase 3 — Complete member design and geotechnical checks

**Deliverables**

- Design beams, columns, slabs, walls, stairs, and foundations using forces from the global analysis; expose unsupported member types clearly.
- Check relevant ULS and SLS requirements, minimum/maximum reinforcement, shear, torsion where applicable, serviceability/deflection, stability/slenderness, durability, and detailing constraints for each scoped code profile.
- Add foundation type selection and site/geotechnical inputs, with bearing pressure/contact, eccentricity, bending, one-way shear, punching, sliding/overturning, settlement, groundwater, and uplift checks as required by the supported scope.
- Separate “analysis passed,” “member design passed,” “detailing passed,” and “engineer approved.” Never convert a missing or failed check into a generic pass.
- Provide batch design plus interactive redesign; after a change, rerun affected analysis/design and show what changed and why.

**Exit gate:** Each member has a governing combination, complete check table, traceable formulas/clauses, status, and actionable failure explanation, validated against benchmarks.

### Phase 4 — Make drawings and schedules a controlled model output

**Deliverables**

- Create a normalized drawing-data layer generated only from the selected, successful analysis/design snapshot.
- Remove hard-coded engineering dimensions, material grades, covers, dates, issue states, sheet counts, and generic “approved” language from engineering sheets. Missing project data should show a deliberate placeholder or block issue.
- Add coordinated GA, foundation, beam, column, slab, stair, sections, details, bar marks, bar bending schedules, quantities, notes, revision history, and calculation-report references for the supported scope.
- Make every label and bar schedule trace to a model member and design result; identify manually overridden details and require review.
- Add drawing consistency checks across sheets: dimensions, levels, member IDs, bar marks, material grades, cover, issue status, sheet index/count, scales, and revision.
- Freeze the source snapshot/revision and design status in each generated file. Failed/stale analyses must prevent “Issued for Construction” export; preliminary output must be visibly watermarked.
- Verify PDF/DXF exports by rendering, opening in target CAD/PDF tools, checking scale/lineweights/fonts, and comparing extracted sheet metadata to the model.

**Exit gate:** A changed member cannot leave one sheet stale; failed designs cannot be represented as approved; drawing packs pass automatic consistency checks and engineer review.

### Phase 5 — Redesign the engineer workflow for beginner and expert paths

**Product shell:** Use a persistent project header, model status, undo/redo, save/sync state, units, active level, and a clear Analysis → Design → Drawings progression. Keep the engineering model visible and put setup/review in focused panels.

**Beginner path**

1. Create/open a generic project and choose the project location/design basis.
2. Set levels, grids, materials, loads, and geotechnical basis with short definitions, examples, units, and source labels.
3. Build from guided structural elements or import DXF with confirmed units, preview, layer mapping, detected geometry, and explicit sample-vs-upload source.
4. Review the interpreted model and a checklist of missing inputs before committing changes.
5. Run validation, analysis, and design as distinct steps; show progress, warnings, failures, governing results, and next actions.
6. Generate a preliminary package only after model/design checks; promote to reviewed/issued states through explicit approval controls.

**Expert path**

- Provide grid and level editing, accurate snapping, precise coordinate entry, property tables, batch edit, selection filters, keyboard shortcuts, undo/redo, copy/array, and model diagnostics.
- Allow direct control of supports, offsets, releases, loading, combinations, mesh/analysis options, and section/material properties within the supported scope.
- Show diagrams and calculation detail in-context; make warnings navigable to the affected element and governing combination.
- Keep the expert route fast; reveal advanced controls without hiding code assumptions or input provenance.

**Both paths**

- Shared project data, calculations, design checks, drawing style, accessibility, print/PDF behavior, and validation rules.
- Units displayed on every numeric field; keyboard-accessible dialogs; clear focus; readable contrast in light and dark themes; responsive layout for laptop-sized screens.
- Destructive operations have undo or an explicit recovery path; auto-save status and stale-result indicators are persistent.

**Exit gate:** Representative engineers can complete a defined project scenario in each path without coaching, and usability tests show they can identify missing inputs, failed checks, stale results, and the current issue status.

### Phase 6 — Make project storage and operations dependable

**Deliverables**

- Add account-based projects, secure authorization, server-side storage, automatic backups, restore, and project export/import with schema migrations.
- Provide revision history, compare, reviewer comments, role-based review/issue permissions, and a tamper-evident audit trail for engineering decisions.
- Add autosave/recovery, offline behavior with conflict resolution, reliable large-project handling, and documented retention/export controls.
- Remove secrets from browser bundles; review file parsing, uploaded files, authorization boundaries, and dependency/security updates.
- Establish supported-browser/device matrix, monitoring, error reporting, incident response, and an accessible support/contact path.

**Exit gate:** Projects survive reload, device change, and supported recovery scenarios; access and issue actions are auditable; sensitive data is not exposed to other users.

### Phase 7 — Release validation and controlled launch

**Required release evidence**

- Engineering validation report signed by reviewers for every supported code profile and member type.
- Regression report and reference benchmark ledger for the exact release build.
- DXF/PDF fixture suite with import/export checks and rendered drawing comparisons.
- End-to-end scenarios for new project → model → loads → analysis → design → review failures → redesign → booklet/BBS → export and reopen.
- User acceptance sessions with Nigerian engineers across beginner and expert paths.
- Security, privacy, accessibility, backup/restore, performance, and browser compatibility reports.
- Release notes, known limitations, supported design scope, training material, migration plan, and issue-response process.

**Exit gate:** No open critical engineering, data-loss, security, drawing-coordination, or export defects; all required reviewers approve the release evidence. Deploy gradually with rollback and monitoring.

## Suggested screen map

| Screen | Single job | Important state shown |
|---|---|---|
| Projects | Create, open, duplicate, archive, import, and restore a project | Last saved, owner/team, current revision, backup status |
| Project setup | Establish jurisdiction/design basis, units, materials, levels, site data, and load assumptions | Required, assumed, missing, and reviewer-confirmed inputs |
| Model workspace | Create and inspect structural geometry | Active level, selected element properties, model diagnostics, unsaved changes |
| Analysis | Validate and run structural analysis | Run ID, input snapshot, warnings, equilibrium, diagrams, reactions, governing cases |
| Design review | Review all member/foundation checks and redesign failures | Status by level/type, governing combination, calculation detail, stale indicator |
| Drawings and reports | Generate, inspect, compare, and issue the coordinated package | Source revision, failure gate, sheet count, revision/issue status, export preview |
| Settings and history | Manage units/theme, users, standards catalogue and audit trail | Who changed what, when, which basis/version, restore/compare actions |

## Verification strategy: make every result checkable

1. **Unit correctness:** Test conversions and dimensional consistency for loads, stresses, lengths, areas, moments, reinforcement, quantities, and drawing scales.
2. **Reference calculations:** Compare selected beams/slabs/columns/footings with independently checked hand calculations and trusted reference programs. Record code editions, inputs, assumptions, and accepted error tolerances.
3. **Structural benchmarks:** Test determinate hand-solvable frames, continuous beams, multi-storey frames, load-path transfers, lateral cases, irregular geometry, and model instability/disconnection cases.
4. **Equilibrium:** Compare applied load totals with support reactions and axial-load accumulation; report unexplained discrepancies and prevent issue when limits are exceeded.
5. **Design boundaries:** Test just below/at/above each code limit, minimum/maximum reinforcement, capacity, deflection, shear, bearing, punching, stability, and detailing constraints.
6. **Metamorphic properties:** Check expected response to proportional load changes, symmetry, mirrored geometry, unit rescaling, and member dimension changes; have engineers define the valid expectations.
7. **DXF robustness:** Exercise supported DXF versions/entities, units, rotated/scaled drawings, layers, blocks, duplicates, paper/model space, malformed files, and no-geometry inputs. Require a preview and explicit user confirmation before application.
8. **Model-to-document traceability:** For every printed number, resolve it to a model object, design result, project setting, or approved manual note. Automatically flag unmapped/fallback text.
9. **End-to-end regression:** Preserve anonymized, generic fixtures for both beginner and expert flows; verify new project through calculations, drawing generation, print/export, and file reopen.
10. **Human review:** Software verification cannot replace engineering review. Require named reviewer approval for calculation methods, code profiles, and representative drawing packs.

## Prioritized first backlog

1. Add a conspicuous **preliminary prototype / not for construction** status until production gates are satisfied; label unsupported analysis scope near the run and drawing actions.
2. Resolve the existing foundation failure/drawing discrepancy tracked in [issue #22](https://github.com/Emkay860/ApexStructure-CAD/issues/22): failed footing checks must gate issue state, and all footing geometry/material values must come from the same result record.
3. Complete the explicit-sample-source fix in [PR #21](https://github.com/Emkay860/ApexStructure-CAD/pull/21) and the reset-level fix in [PR #19](https://github.com/Emkay860/ApexStructure-CAD/pull/19); add regression coverage for both behaviors.
4. Write the initial supported-scope and code-basis specification with Nigerian engineer review before claiming Nigerian-standard compliance.
5. Create a versioned calculation result schema and reference benchmark ledger, then test every existing formula against independently checked cases.
6. Replace static drawing engineering values with a single normalized, versioned drawing model; add drawing consistency and stale-result gates.
7. Prototype and test the guided Beginner and precise Expert model authoring flows on the same underlying data.
8. Replace browser-only project persistence with recoverable project storage before inviting users to trust it with live project data.

## Sources and reference links

- [ProtaStructure product overview](https://protasoftware.com/products/ProtaStructure/) — vendor's description of its integrated model, analysis, design, documentation, and drawing workflow.
- [ProtaStructure 2024 interface and modules](https://support.protasoftware.com/portal/en/kb/articles/introduction-to-the-user-interface-of-protastructure-2024) — vendor training material describing model analysis, member design/detailing, foundation design, stairs, and quantities.
- [Orion 18 beam design workflow](https://www.thebimcenter.com/2015/07/orion-18-how-to-design-beam.html) — training walkthrough showing batch design, interactive review of failures, diagrams, and reports.
- [Orion training manual overview](https://www.scribd.com/doc/204226821/Standard-Training-Manual-Csc-Orion) — historical training material covering model build, analysis, member design, detailing, and cross-checks. Treat as historical product reference, not a current specification.
- [Federal National Building Code copy](https://fmhud.gov.ng/themes/front_end_themes_01/images/download/25080529456.pdf) — official ministry-hosted document; confirm state adoption and current authority requirements for each project.
- [Standards Organisation of Nigeria civil/building catalogue](https://www.son.gov.ng/library/?g=civil&s=2&t=groups-opac) — catalogue to verify standard identifiers and titles; acquire/consult authoritative licensed texts for design implementation.
- [Nasarawa Urban Development Board handbook](https://naudb.ng/storage/2022/10/NUDB-Handbook-and-Regulations.pdf) — example of state/local submission expectations; not a nationwide rule.

