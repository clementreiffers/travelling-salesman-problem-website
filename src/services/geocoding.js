export const searchAddress = async (query, { signal } = {}) => {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const params = new URLSearchParams({
    q: trimmed,
    format: "json",
    limit: "5",
    addressdetails: "1",
  });
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?${params.toString()}`,
    {
      signal,
      headers: {
        Accept: "application/json",
      },
    }
  );
  if (!res.ok) {
    throw new Error(`Nominatim error (${res.status})`);
  }
  const data = await res.json();
  return data.map((item) => ({
    name: item.display_name.split(",").slice(0, 2).join(",").trim(),
    fullName: item.display_name,
    lat: Number.parseFloat(item.lat),
    lng: Number.parseFloat(item.lon),
  }));
};
