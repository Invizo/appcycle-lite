import type { Partner } from "@prisma/client";
import { ActionForm, Field, FormMessage, Submit } from "@/components/form";
import { createPartner, savePartner } from "../actions";

export function PartnerForm({ partner }: { partner?: Partner }) {
  return (
    <ActionForm action={partner ? savePartner : createPartner} className="stack">
      <div className="grid">
        <Field label="Name" name="name" defaultValue={partner?.name} autoComplete="off" />
        <Field label="Email" name="email" type="email" defaultValue={partner?.email} autoComplete="off" hint="Their own stores earn no commission. They are recognised by this address." />
        {partner ? <input type="hidden" name="id" value={partner.id} /> : <Field label="Code" name="code" autoComplete="off" spellCheck={false} hint="The end of their link. It cannot be changed later." />}
        <Field label="Commission in percent" name="rate" inputMode="decimal" defaultValue={partner ? partner.rateBps / 100 : 20} />
        <Field label="Days on hold" name="holdDays" inputMode="numeric" defaultValue={partner?.holdDays ?? 30} hint="Commission becomes payable after this, so refunds can arrive first." />
        <Field label="Months of commission" name="months" inputMode="numeric" defaultValue={partner ? (partner.commissionMonths ?? "") : 12} hint="Leave it empty for as long as the store pays." />
      </div>
      <FormMessage />
      <div><Submit>{partner ? "Save" : "Add partner"}</Submit></div>
    </ActionForm>
  );
}
