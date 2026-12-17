"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MaterialEditorModal, type MaterialDraft } from "@/components/admin/material-editor";

export default function NewMaterialPage() {
  const router = useRouter();
  const [open, setOpen] = useState(true);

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
      initial={null}
      moduleId=""
      open={open}
      onClose={handleClose}
      onSaved={handleSaved}
    />
  );
}
