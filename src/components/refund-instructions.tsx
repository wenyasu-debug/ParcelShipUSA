import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";

export function RefundInstructions({ operator = false }: { operator?: boolean }) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("labels.refundTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="list-decimal space-y-2 pl-4 text-sm text-muted-foreground">
          <li>{t("labels.refundVoid")}</li>
          <li>{t("labels.refundStatement")}</li>
          <li>{operator ? t("labels.refundPaypalOp") : t("labels.refundPaypal")}</li>
        </ol>
      </CardContent>
    </Card>
  );
}
