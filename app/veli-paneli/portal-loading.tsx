import "./veli.css";
import "./course-summary.css";

export default function PortalLoading({title = "Veli Paneli"}: {title?: string}) {
  return <main className="guardianShell guardianLoading">
    <header className="guardianTop">
      <div className="guardianBrand">
        <span className="guardianBrandMark guardianPortalMark"><img src="/sprint-logo.png?v=6" width={44} height={44} alt="" /></span>
        <span><strong>SPRİNT</strong><small>Yüzme Okulu Portalı</small></span>
      </div>
    </header>
    <div className="guardianContent">
      <h1 className="guardianSectionTitle" aria-label={title+" · Bilgiler yükleniyor"}><span role="status">Bilgiler yükleniyor…</span></h1>
      
      <div className="vSkeleton" aria-hidden="true" /><section className="vCard" aria-hidden="true">{[100,76,88].map(width=><div key={width} className="vSkeleton" style={{height:16,width:width+"%",margin:"12px 0"}} />)}</section>
    </div>
  </main>;
}
