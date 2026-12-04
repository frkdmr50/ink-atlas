# INK ATLAS

Kadın ve erkek 3D modellerinde dövmenin yerini, yönünü ve yaklaşık boyutunu denemek için etkileşimli prototip.

- Örnek desen seç veya kendi görselini ekle. Eklediğin görsel tarayıcıda işlenir.
- Bölgeyi ve varsa tarafını seç. Dövmeyi sürükleyebilir, boyutunu ve yönünü değiştirebilirsin.
- **Sanatçı için görseli indir** düğmesi yakın planı, tam vücut görünümünü ve desenin tamamını yüksek çözünürlüklü tek PNG olarak kaydeder.

## Yerelde çalıştırma

Depo kökünden `python3 -m http.server 8000 --directory docs` komutunu çalıştır ve `http://localhost:8000` adresini aç.

## Yayın

GitHub Pages, `main` dalındaki `/docs` klasörünü yayımlar. Site değişiklikleri bu klasöre gönderildiğinde aynı adres güncellenir.

Model kaynak bilgisi `docs/models/LICENSE.CC0.md`, Three.js lisansı `docs/vendor/THREE-LICENSE.txt` dosyasındadır. `tools/bake-models.py` model hazırlamak için kullanılır. Hazır modeller `docs/models/` klasöründedir.
