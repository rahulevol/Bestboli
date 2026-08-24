import Image from "next/image";

export interface ProductGalleryProps {
  productName: string;
  primaryImageUrl?: string | null;
  additionalImages?: string[];
  preloadPrimaryImage?: boolean;
  className?: string;
}

function isRemoteImage(source: string) {
  return source.startsWith("https://") || source.startsWith("http://");
}

function isManagedProductImage(source: string) {
  if (!process.env.SUPABASE_URL) return false;
  try {
    const image = new URL(source);
    const storage = new URL(process.env.SUPABASE_URL);
    return image.origin === storage.origin && image.pathname.startsWith("/storage/v1/object/public/product-images/");
  } catch { return false; }
}

function fallbackInitials(value: string) {
  return (
    value
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "BB"
  );
}

export function ProductGallery({
  productName,
  primaryImageUrl,
  additionalImages = [],
  preloadPrimaryImage = false,
  className = "",
}: ProductGalleryProps) {
  const images = Array.from(
    new Set(
      [primaryImageUrl, ...additionalImages]
        .map((source) => source?.trim())
        .filter((source): source is string => Boolean(source)),
    ),
  );

  if (!images.length) {
    return (
      <div
        className={`product-gallery product-gallery--empty${className ? ` ${className}` : ""}`}
        role="img"
        aria-label={`No product images are available for ${productName}`}
      >
        <strong aria-hidden="true">{fallbackInitials(productName)}</strong>
        <span aria-hidden="true">Best Boli</span>
      </div>
    );
  }

  return (
    <section
      className={`product-gallery${className ? ` ${className}` : ""}`}
      aria-label={`${productName} product gallery`}
    >
      <div className="product-gallery__grid">
        {images.map((source, index) => {
          const isPrimary = index === 0;
          return (
            <figure
              className={`product-gallery__item${isPrimary ? " product-gallery__item--primary" : " product-gallery__item--additional"}`}
              key={source}
            >
              <Image
                className="product-gallery__image"
                src={source}
                alt={isPrimary ? `${productName} product image` : `${productName}, additional view ${index}`}
                width={isPrimary ? 1000 : 480}
                height={isPrimary ? 1250 : 600}
                sizes={isPrimary ? "(max-width: 760px) 100vw, 55vw" : "(max-width: 760px) 42vw, 220px"}
                preload={isPrimary && preloadPrimaryImage}
                unoptimized={isRemoteImage(source) && !isManagedProductImage(source)}
              />
            </figure>
          );
        })}
      </div>
    </section>
  );
}
