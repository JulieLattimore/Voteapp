export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh">
      <body style={{ fontFamily: "sans-serif", margin: 0, padding: 16 }}>{children}</body>
    </html>
  );
}


