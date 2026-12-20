import { useToast } from "primevue/usetoast";

export function useNotifications() {
  const toast = useToast();
  return {
    success: (summary: string) =>
      toast.add({ severity: "success", summary, life: 2500 }),
    warn: (summary: string) =>
      toast.add({ severity: "warn", summary, life: 5000 }),
    error: (summary: string) =>
      toast.add({ severity: "error", summary, life: 6000 }),
  };
}
