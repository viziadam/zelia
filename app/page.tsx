export default function Home() {
  return (
    <main>
      <h1>{process.env.BRAND_NAME ?? '{{BRAND}}'}</h1>
    </main>
  );
}
