type Props = {
  width?: number;
  height?: number;
  className?: string;
};

export const MorseIcon = ({ width = 64, height = 64, className }: Props) => (
  <div
    aria-label="Morse"
    className={`flex items-center justify-center rounded-md ${className || ''}`}
    style={{
      backgroundColor: '#16181C',
      height: `${height}px`,
      width: `${width}px`,
    }}
  >
    <svg viewBox="-12 -12 24 24" width={width * 0.5} height={height * 0.5} xmlns="http://www.w3.org/2000/svg">
      <title>Morse</title>
      <path d="M-0.8 -12C-0.8 -7 -5.8 -2 -10.8 -2C-5.8 -2 -0.8 3 -0.8 8Z" fill="#F1F2F4" />
      <path d="M0.8 -8C0.8 -3 5.8 2 10.8 2C5.8 2 0.8 7 0.8 12Z" fill="#F1F2F4" />
    </svg>
  </div>
);
