import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useState } from 'react'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { CatalogForm } from './CatalogForm.jsx'
import { WhealShapeSvg } from '../../shared/ui/WhealShapeSvg.jsx'
import { matchWhealMorphology } from '../../shared/ui/clinical-labels.js'

export function DrugsPage() {
  const { session } = useSession()
  const canRead = hasAllowedAction(session?.user, 'catalogs.read')
  const canWrite = hasAllowedAction(session?.user, 'catalogs.write')
  const [drugsRevision, setDrugsRevision] = useState(0)
  const [whealRevision, setWhealRevision] = useState(0)
  const [activeSection, setActiveSection] = useState('cat-drugs')
  const recovery = useMutationRecovery('catalogs')
  const drugLatch = recovery.forKey('catalog:create-drug')
  const whealLatch = recovery.forKey('catalog:create-wheal')
  const reloadDrugs = () => setDrugsRevision((value) => value + 1)
  const reloadWheal = () => setWhealRevision((value) => value + 1)
  if (!canRead) {
    return (
      <section>
        <h1>Danh mục thuốc và đặc điểm sẩn phù</h1>
        <p role="alert">Bạn không có quyền xem danh mục thuốc và đặc điểm sẩn phù.</p>
      </section>
    )
  }
  return <section><h1>Danh mục thuốc và đặc điểm sẩn phù</h1>
    <SectionJumpBar
      tabbed
      defaultSectionId="cat-drugs"
      activeId={activeSection}
      onSelect={setActiveSection}
      allowToggleAll={canWrite}
      sections={[
        { id: 'cat-drugs', label: 'Danh mục thuốc' },
        { id: 'cat-wheal', label: 'Đặc điểm sẩn phù' },
      ]}
    />
    <section id="cat-drugs" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'cat-drugs'}>
      {canWrite && <CatalogForm kind="drugs" reload={reloadDrugs} recovery={drugLatch} />}
      <RemoteTable path="/catalogs/drugs" refreshKey={drugsRevision} title="Thuốc" idField="ma_thuoc" search columns={[
        ['ma_thuoc', 'Mã thuốc'], ['ten_thuoc', 'Tên thuốc'], ['hoat_chat', 'Hoạt chất'], ['nhom_dieu_tri', 'Nhóm điều trị'],
      ]} renderDetails={canWrite ? ((initial) => <CatalogForm kind="drugs" id={initial.ma_thuoc} initial={initial} reload={reloadDrugs} inline />) : undefined} />
    </section>
    <section id="cat-wheal" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'cat-wheal'}>
      {canWrite && <CatalogForm kind="wheal-characteristics" reload={reloadWheal} recovery={whealLatch} />}
      <RemoteTable path="/catalogs/wheal-characteristics" refreshKey={whealRevision} title="Đặc điểm sẩn phù" idField="ma_dac_diem_san_phu" columns={[
        ['ma_dac_diem_san_phu', 'Mã'],
        ['_svg', 'Minh họa', {
          render: (_v, row) => {
            const key = matchWhealMorphology(row.ten_dac_diem)
            return key ? <WhealShapeSvg shapeKey={key} size={32} /> : '—'
          },
        }],
        ['ten_dac_diem', 'Đặc điểm'],
        ['mo_ta', 'Mô tả'],
      ]} renderDetails={canWrite ? ((initial) => <CatalogForm kind="wheal-characteristics" id={initial.ma_dac_diem_san_phu} initial={initial} reload={reloadWheal} inline />) : undefined} />
    </section>
  </section>
}
