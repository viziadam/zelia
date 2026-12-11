export default function Home() {
  return (
    <main className="container-shop py-16">
      <h1>{process.env.BRAND_NAME ?? '{{BRAND}}'}</h1>
    </main>
  );
}
