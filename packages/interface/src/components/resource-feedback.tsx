import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState, InlineNotice, LoadingState } from "@/components/workspace";
import { useTranslation } from "@/lib/i18n";

export function ResourceFeedback<T>({
  data,
  error,
  loading,
  onRetry,
  children,
  empty,
  loadingFallback,
}: {
  data: T | null;
  error: string | null;
  loading: boolean;
  onRetry: () => void;
  children: (data: T) => ReactNode;
  empty?: ReactNode;
  loadingFallback?: ReactNode;
}) {
  const t = useTranslation();
  // Match the error/data child slots below so the loading shell keeps its DOM identity.
  if (!data && loading)
    return (
      <>
        {null}
        {loadingFallback ?? <LoadingState />}
      </>
    );
  if (!data && error)
    return (
      <ErrorState
        title={t("Couldn’t load this page", "此页暂时无法加载")}
        message={error}
        onRetry={onRetry}
      />
    );
  if (!data) return <>{empty ?? null}</>;
  return (
    <>
      {error && (
        <InlineNotice
          action={
            <Button size="sm" variant="ghost" onClick={onRetry}>
              {t("Retry", "重试")}
            </Button>
          }
        >
          {t(
            "Refresh failed. Showing the last available data.",
            "刷新失败，显示的是上次成功取到的数据。",
          )}{" "}
          {error}
        </InlineNotice>
      )}
      {children(data)}
    </>
  );
}
