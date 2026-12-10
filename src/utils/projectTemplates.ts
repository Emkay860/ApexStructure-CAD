import { Project } from "../types";

/** Convert only the identifiable built-in starter project from older releases.
 * Geometry and all other saved user projects remain unchanged.
 */
export function normalizeLegacyStarterProject(project: Project): Project {
  const isLegacyStarter = project.id === "proj_lekki_1" && (
    project.name === "Lekki Multi-Storey Health Center Block" ||
    project.name === "Lekki Dual-Storey Health Center Block" ||
    project.client === "Royal Medical Care Foundation Ltd"
  );

  if (!isLegacyStarter) return project;

  return {
    ...project,
    name: "Sample 3x3 RC Frame (Demo)",
    location: "Sample Site, Nigeria (Demo)",
    client: "Demo Client",
    designedBy: "Not specified",
    checkedBy: "Not specified"
  };
}
