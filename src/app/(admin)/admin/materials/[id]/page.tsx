"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MaterialEditorModal, type MaterialDraft } from "@/components/admin/material-editor";

export default function EditMaterialPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);

  // In a real implementation, you'd fetch the material data here
  // For now, this is a placeholder that would need server-side data fetching
  const initial: MaterialDraft | null = null;

  function handleSaved() {
    setOpen(false);
    router.push("/admin/materials");
    router.refresh();
  }

  function handleClose() {
    setOpen(false);
    router.push("/admin/materials");
  }

  return (
    <MaterialEditorModal
      initial={initial}
      moduleId=""
      open={open}
      onClose={handleClose}
      onSaved={handleSaved}
    />
  );
}
