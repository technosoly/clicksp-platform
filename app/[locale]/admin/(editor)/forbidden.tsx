import AdminForbidden from "../(panel)/forbidden";

/** Shown with HTTP 403 when an admin without appearance.edit opens the editor (only the Super Admin holds it). */
export default function EditorForbidden() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-muted p-4">
      <AdminForbidden />
    </main>
  );
}
