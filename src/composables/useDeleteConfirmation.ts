import { useConfirm } from "primevue/useconfirm";

export function useDeleteConfirmation() {
  const confirm = useConfirm();
  return ({
    header,
    message,
    accept,
    acceptLabel = "Confirmer la suppression",
  }: {
    header: string;
    message: string;
    accept: () => void;
    acceptLabel?: string;
  }) =>
    confirm.require({
      header,
      message,
      accept,
      defaultFocus: "reject",
      rejectProps: { label: "Annuler", variant: "text" },
      acceptProps: { label: acceptLabel, severity: "danger" },
    });
}
