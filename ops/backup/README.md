# SprintOS veri yedeği

Ubuntu sunucusunda PostgreSQL veritabanını ve Supabase Storage nesnelerini aynı şifreli restic anlık görüntüsüne alın. Bu işlem uygulama kodunu, sunucu ayarlarını ve servis parolalarını kapsamaz. Veritabanı ve nesne deposu ayrı servisler olduğundan ortak bir işlem anı garanti edilmez.

## Kurulum

1. PostgreSQL sunucusuyla uyumlu pg_dump ve pg_restore, rclone ve restic kurun. Ayrı bir sprintos-backup servis hesabı oluşturun. ops/backup dizinini /opt/sprintos/ops/backup konumuna yerleştirin.
2. Sunucudan bağımsız, kuruma ait bir hedefte restic deposu oluşturun. Şifreyi kurtarma için ayrıca saklayın. Servis hesabına veritabanını tamamen okuyabilen bir bağlantı, Supabase Storage kovalarını okuyabilen bir rclone yapılandırması ve yedek hedefine yazma yetkisi tanımlayın.
3. /etc/sprintos/backup.env içinde PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSFILE, PGSSLMODE, BACKUP_STORAGE_SOURCE (tüm ilgili kovaları kapsayan rclone kaynağı), RCLONE_CONFIG, RESTIC_REPOSITORY ve RESTIC_PASSWORD_FILE değerlerini tanımlayın. Hedefin gerektirdiği ortam değişkenlerini ekleyin. Gizli dosyalar için sahiplik ve 0600 izinlerini ayarlayın. Sunucuda bir tam kopya için yeterli geçici alan ayırın.
4. .service ve .timer dosyalarını /etc/systemd/system içine kopyalayıp aşağıdaki komutları çalıştırın.

```sh
sudo systemctl daemon-reload
sudo systemctl start sprintos-backup.service
sudo journalctl -u sprintos-backup.service -n 30
```

İlk yedeği doğrulamak için aynı depo ayarlarıyla `restic snapshots --tag sprintos` çalıştırın. İlk anlık görüntüyü kimliğiyle ayrı, boş bir dizine geri yükleyin. Veritabanı arşivini ayrı bir test veritabanına yükleyip kayıtları, kova listesini ve örnek dosyaları kaynakla karşılaştırın. Canlı veritabanını geri yükleme hedefi olarak kullanmayın.

```sh
sudo systemctl enable --now sprintos-backup.timer
systemctl list-timers sprintos-backup.timer
```

**Şimdi yedekle** için sunucuda `sudo systemctl start sprintos-backup.service` çalıştırın. Zamanlayıcı da aynı servisi başlatır. Aynı servis eşzamanlı iki kez çalışmaz. Başarısız çalışmaları systemd günlüğünden kontrol edin. Otomatik silme tanımlı değildir. Hedefteki boş alanı izleyin.
