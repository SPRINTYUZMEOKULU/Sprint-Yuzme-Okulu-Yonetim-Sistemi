# DeHost üzerinde izole SprintOS provası

Bu imaj yalnızca oturumsuz kontroller içindir. Geçersiz Supabase adresi derlemeye sabitlenir. Gerçek anahtar eklemeyin. Komutları depo kökünden çalıştırın. İnşa sırasında paket indirilir. Çalışan konteynerde ağ ve dış port yoktur.

```sh
set -eu
git archive HEAD app lib public types middleware.ts next-env.d.ts next.config.ts tsconfig.json package.json package-lock.json deploy/dehost/Dockerfile | docker build -t sprintos-probe:local -f deploy/dehost/Dockerfile -
id=$(docker run -d --network none --memory 3g --cpus 2 --cap-drop ALL --security-opt no-new-privileges sprintos-probe:local)
trap 'docker rm -f "$id"' EXIT
for i in $(seq 1 30); do
  docker exec "$id" node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))" && break
  sleep 1
done
docker exec -i "$id" node <deploy/dehost/probe.cjs
```

## Geçiş ve geri dönüş

- Önce Git sürümünü, Vercel üretim dağıtım kimliğini, alan adı hedeflerini ve TTL değerlerini kaydedin. DeHost denemesini üretimden ayrı tutun.
- Supabase için güncel yedeğin zamanını, kapsamını ve geri yüklenebilirliğini doğrulayın. Ayrı bir ortamda şema, roller, RLS, işlevler, Auth ve Storage kapsamını kontrol edin. Öğrenci, dönem, ödeme, yoklama, telafi ve makbuz tablolarının adetlerini ve ödeme toplamlarını aynı tutarlı anlık görüntüyle karşılaştırın. Kişisel verileri test günlüklerine yazmayın.
- Canlı servis erişimini İşNet yazılı olarak onaylamadan gönderici açılmamalı. Test URL'si üretim için kullanılamaz. Ödeme kimliği, ETTN ve dış belge kodu üzerinden paralel istek, zaman aşımı, iptal ve yeniden deneme senaryolarını sentetik verilerle doğrulayın. Belirsiz sonuçta yeniden göndermeden önce durum sorgulayın.
- Oturumlu rol, güvenli ödeme, tahsilat, bildirim ve yük testleri geçene kadar DNS ve Vercel üretimi korunur. Gerçek belge için ayrıca onay gerekir.
- Geçiş onayından sonra tek bir aktif gönderici çalıştırın. Hata halinde yeni göndericiyi durdurun, bekleyen işlemleri mutabakata alın, trafiği önceki Vercel dağıtımına döndürün. Aynı Supabase kullanılıyorsa uygulama geri dönüşü sırasında veritabanını eski yedeğe döndürmeyin. Yeni tahsilatları koruyun ve durumları tekrar karşılaştırın.
