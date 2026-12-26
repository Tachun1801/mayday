import { RemoteTable } from '../../shared/ui/DataView.jsx'
import { SectionJumpBar } from '../../shared/ui/SectionJumpBar.jsx'
import { ConfirmDeleteButton } from '../../shared/ui/ConfirmDeleteButton.jsx'
import { useMutationRecovery } from '../../shared/use-mutation-recovery.js'
import { useState } from 'react'
import { useSession } from '../auth/context.js'
import { hasAllowedAction } from '../auth/session.js'
import { CatalogForm } from './CatalogForm.jsx'
import { WhealShapeSvg } from '../../shared/ui/WhealShapeSvg.jsx'
import { matchWhealColorSwatch, matchWhealMorphology } from '../../shared/ui/clinical-labels.js'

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
      ]} renderDetails={canWrite ? ((initial) => <>
        <CatalogForm kind="drugs" id={initial.ma_thuoc} initial={initial} reload={reloadDrugs} inline />
        <div style={{ marginTop: '0.5rem' }}>
          <ConfirmDeleteButton
            path={`/catalogs/drugs/${encodeURIComponent(initial.ma_thuoc)}`}
            label="Xóa thuốc"
            confirmLabel={`Xác nhận xóa thuốc ${initial.ten_thuoc} (${initial.ma_thuoc})? Chỉ xóa được khi chưa có đơn thuốc nào tham chiếu.`}
            onDeleted={reloadDrugs}
          />
        </div>
      </>) : undefined} />
    </section>
    <section id="cat-wheal" className="jump-section" hidden={activeSection !== '__all__' && activeSection !== 'cat-wheal'}>
      {canWrite && <CatalogForm kind="wheal-characteristics" reload={reloadWheal} recovery={whealLatch} />}
      <RemoteTable path="/catalogs/wheal-characteristics" refreshKey={whealRevision} title="Đặc điểm sẩn phù" idField="ma_dac_diem_san_phu" columns={[
        ['ma_dac_diem_san_phu', 'Mã'],
        ['_svg', 'Minh họa', {
          render: (_v, row) => {
            const key = matchWhealMorphology(row.ten_dac_diem)
            if (key) return <WhealShapeSvg shapeKey={key} size={32} />
            const swatch = matchWhealColorSwatch(row.ten_dac_diem)
            if (swatch) {
              return (
                <span
                  title={swatch.label}
                  aria-label={`Màu sắc: ${swatch.label}`}
                  style={{
                    display: 'inline-block',
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: swatch.hex,
                    border: '1px solid var(--dm-border-strong)',
                    verticalAlign: 'middle',
                  }}
                />
              )
            }
            return '—'
          },
        }],
        ['ten_dac_diem', 'Đặc điểm'],
        ['mo_ta', 'Mô tả'],
      ]} renderDetails={canWrite ? ((initial) => <>
        <CatalogForm kind="wheal-characteristics" id={initial.ma_dac_diem_san_phu} initial={initial} reload={reloadWheal} inline />
        <div style={{ marginTop: '0.5rem' }}>
          <ConfirmDeleteButton
            path={`/catalogs/wheal-characteristics/${encodeURIComponent(initial.ma_dac_diem_san_phu)}`}
            label="Xóa đặc điểm"
            confirmLabel={`Xác nhận xóa đặc điểm "${initial.ten_dac_diem}"? Chỉ xóa được khi chưa có hồ sơ nào tham chiếu.`}
            onDeleted={reloadWheal}
          />
        </div>
      </>) : undefined} />
    </section>
  </section>
}
