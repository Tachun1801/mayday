import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useState } from 'react'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { CatalogForm } from './CatalogForm.jsx'

export function DrugsPage() {
  const { session } = useSession()
  const canWrite = hasAllowedAction(session?.user, 'catalogs.write')
  const [drugsRevision, setDrugsRevision] = useState(0)
  const [whealRevision, setWhealRevision] = useState(0)
  const recovery = useMutationRecovery('catalogs')
  const drugLatch = recovery.forKey('catalog:create-drug')
  const whealLatch = recovery.forKey('catalog:create-wheal')
  const reloadDrugs = () => setDrugsRevision((value) => value + 1)
  const reloadWheal = () => setWhealRevision((value) => value + 1)
  return <section><h1>Danh mục thuốc và đặc điểm sẩn phù</h1>
    <SectionJumpBar
      allowToggleAll={canWrite}
      sections={[
        { id: 'cat-drugs', label: 'Danh mục thuốc' },
        { id: 'cat-wheal', label: 'Đặc điểm sẩn phù' },
      ]}
    />
    <section id="cat-drugs" className="jump-section">
      <CatalogForm kind="drugs" reload={reloadDrugs} recovery={drugLatch} />
      <RemoteTable path="/catalogs/drugs" refreshKey={drugsRevision} title="Thuốc" idField="ma_thuoc" search columns={[
        ['ma_thuoc', 'Mã thuốc'], ['ten_thuoc', 'Tên thuốc'], ['hoat_chat', 'Hoạt chất'], ['nhom_dieu_tri', 'Nhóm điều trị'],
      ]} renderDetails={(initial) => <CatalogForm kind="drugs" id={initial.ma_thuoc} initial={initial} reload={reloadDrugs} />} />
    </section>
    <section id="cat-wheal" className="jump-section">
      <CatalogForm kind="wheal-characteristics" reload={reloadWheal} recovery={whealLatch} />
      <RemoteTable path="/catalogs/wheal-characteristics" refreshKey={whealRevision} title="Đặc điểm sẩn phù" idField="ma_dac_diem_san_phu" columns={[
        ['ma_dac_diem_san_phu', 'Mã'], ['ten_dac_diem', 'Đặc điểm'], ['mo_ta', 'Mô tả'],
      ]} renderDetails={(initial) => <CatalogForm kind="wheal-characteristics" id={initial.ma_dac_diem_san_phu} initial={initial} reload={reloadWheal} />} />
    </section>
  </section>
}
