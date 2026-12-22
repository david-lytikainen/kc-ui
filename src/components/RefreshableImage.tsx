import { ComponentPropsWithoutRef, useState } from "react";

type Props = ComponentPropsWithoutRef<"img"> & { src: string; renew: () => Promise<string | undefined> };

export default function RefreshableImage({ src, renew, alt, ...props }: Props) {
  const [retry, setRetry] = useState<{ original: string; url: string }>();
  const renewed = retry?.original === src;

  async function handleError() {
    if (renewed) return;
    const url = await renew().catch(() => undefined);
    if (url) setRetry({ original: src, url });
  }

  return <img {...props} src={renewed ? retry.url : src} alt={alt} onError={handleError} />;
}
