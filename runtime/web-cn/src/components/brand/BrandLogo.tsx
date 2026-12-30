import Image from 'next/image';

type BrandLogoProps = {
  size?: number;
  className?: string;
  alt?: string;
};

/** 国内版页面内品牌标。旁边已有「多端燕」文字时作为装饰图。 */
export function BrandLogo({ size = 36, className = '', alt = '' }: BrandLogoProps) {
  return (
    <Image
      src="/logo-rounded.png"
      alt={alt}
      width={size}
      height={size}
      className={className}
      aria-hidden={alt ? undefined : true}
      unoptimized
    />
  );
}
