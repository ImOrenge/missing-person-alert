import '../styles/components/report-dialog.css';
import React, { useState, useEffect, useRef } from 'react';
import { useEmergencyStore } from '../stores/emergencyStore';
import { MissingPersonType } from '../types';
import { toast } from 'react-toastify';
import { getAuth } from 'firebase/auth';
import { loadRecaptchaScript, executeRecaptcha } from '../utils/recaptcha';
import { loadGoogleMapsScript } from '../utils/googleMapsLoader';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  isPage?: boolean;
}

type LocationSelection = {
  address: string;
  lat: number;
  lng: number;
};

interface LocationSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (selection: LocationSelection) => void;
  initialQuery?: string;
}

const LocationSearchModal: React.FC<LocationSearchModalProps> = ({ isOpen, onClose, onSelect, initialQuery = '' }) => {
  const [query, setQuery] = useState(initialQuery);
  const [predictions, setPredictions] = useState<google.maps.places.AutocompletePrediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [servicesReady, setServicesReady] = useState(false);

  const autocompleteServiceRef = useRef<google.maps.places.AutocompleteService | null>(null);
  const placesServiceRef = useRef<google.maps.places.PlacesService | null>(null);
  const googleInstanceRef = useRef<typeof google | null>(null);
  const hiddenContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setServicesReady(false);
    let mounted = true;

    loadGoogleMapsScript()
      .then((googleMaps) => {
        if (!mounted) return;

        googleInstanceRef.current = googleMaps;
        autocompleteServiceRef.current = new googleMaps.maps.places.AutocompleteService();

        if (!hiddenContainerRef.current) {
          const container = document.createElement('div');
          container.style.display = 'none';
          document.body.appendChild(container);
          hiddenContainerRef.current = container;
        }

        placesServiceRef.current = new googleMaps.maps.places.PlacesService(hiddenContainerRef.current!);
        setServicesReady(true);
        setErrorMessage(null);
      })
      .catch((error) => {
        console.error('Google Places 서비스 초기화 실패:', error);
        setErrorMessage('주소 검색 서비스를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
        setServicesReady(false);
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setQuery(initialQuery || '');
    setPredictions([]);
    setErrorMessage(null);
  }, [isOpen, initialQuery]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
      if (initialQuery) {
        inputRef.current.select();
      }
    }
  }, [isOpen, initialQuery]);

  useEffect(() => {
    if (!isOpen || !servicesReady) {
      return;
    }

    const trimmed = query.trim();
    if (!trimmed) {
      setLoading(false);
      setPredictions([]);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    const handler = window.setTimeout(() => {
      const autocomplete = autocompleteServiceRef.current;
      const googleMaps = googleInstanceRef.current;
      if (!autocomplete || !googleMaps) {
        setLoading(false);
        setPredictions([]);
        setErrorMessage('자동완성 서비스를 사용할 수 없습니다.');
        return;
      }

      autocomplete.getPlacePredictions(
        {
          input: trimmed,
          componentRestrictions: { country: ['kr'] },
          types: ['geocode']
        },
        (results, status) => {
          if (!isOpen) {
            return;
          }

          setLoading(false);

          if (status !== googleMaps.maps.places.PlacesServiceStatus.OK || !results) {
            setPredictions([]);
            if (status === googleMaps.maps.places.PlacesServiceStatus.ZERO_RESULTS) {
              setErrorMessage('검색 결과가 없습니다. 다른 키워드를 입력해보세요.');
            } else {
              setErrorMessage('주소를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');
            }
            return;
          }

          setPredictions(results);
          setErrorMessage(null);
        }
      );
    }, 250);

    return () => {
      window.clearTimeout(handler);
    };
  }, [isOpen, query, servicesReady]);

  useEffect(() => {
    return () => {
      if (hiddenContainerRef.current) {
        document.body.removeChild(hiddenContainerRef.current);
        hiddenContainerRef.current = null;
      }
    };
  }, []);

  const handleSelectPrediction = (prediction: google.maps.places.AutocompletePrediction) => {
    const googleMaps = googleInstanceRef.current;
    const placesService = placesServiceRef.current;

    if (!googleMaps || !placesService) {
      setErrorMessage('장소 세부 정보를 불러올 수 없습니다.');
      return;
    }

    setLoading(true);
    placesService.getDetails(
      {
        placeId: prediction.place_id,
        fields: ['formatted_address', 'geometry']
      },
      (place, status) => {
        setLoading(false);

        if (
          status !== googleMaps.maps.places.PlacesServiceStatus.OK ||
          !place ||
          !place.geometry ||
          !place.geometry.location
        ) {
          setErrorMessage('선택한 장소 정보를 불러오지 못했습니다. 다시 시도해주세요.');
          return;
        }

        onSelect({
          address: place.formatted_address || prediction.description,
          lat: place.geometry.location.lat(),
          lng: place.geometry.location.lng()
        });
        setQuery('');
        setPredictions([]);
        onClose();
      }
    );
  };

  return (
    <div
      className="c-report-surface-1a4d140a"
      onClick={onClose}
    >
      <div
        className="c-report-surface-8326c06a"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="c-report-surface-fb288fc5" >
          <h3 className="c-report-surface-4916223b" >실종 위치 검색</h3>
          <button
            type="button"
            onClick={onClose}
            className="c-report-surface-e5408946"
          >
            ×
          </button>
        </div>

        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="예: 서울특별시 중구 명동길 123"
          disabled={!servicesReady}
          className="c-report-surface-d00d37b1" style={{backgroundColor: servicesReady ? 'white' : '#f1f3f5', color: servicesReady ? '#2c3e50' : '#95a5a6'}}
        />

        <div className="c-report-surface-dc2d76bd" >
          {servicesReady
            ? '검색어를 입력하면 하단에 자동완성 목록이 표시됩니다. 주소를 선택하면 지도 좌표가 자동으로 등록됩니다.'
            : '주소 검색 서비스를 준비 중입니다...'}
        </div>

        <div
          className="c-report-surface-9e0bad9b"
        >
          {loading && (
            <div className="c-report-surface-d620c0f7" >검색 중...</div>
          )}

          {!loading && predictions.length === 0 && query.trim() && !errorMessage && (
            <div className="c-report-surface-d620c0f7" >검색 결과가 없습니다.</div>
          )}

          {errorMessage && (
            <div className="c-report-surface-497343ec" >{errorMessage}</div>
          )}

          {predictions.map((prediction) => (
            <button
              key={prediction.place_id}
              type="button"
              onClick={() => handleSelectPrediction(prediction)}
              className="c-report-surface-b3b77a92"
            >
              <div className="c-report-surface-709273dd" >{prediction.structured_formatting.main_text}</div>
              <div className="c-report-surface-7518515b" >{prediction.structured_formatting.secondary_text || prediction.description}</div>
            </button>
          ))}
        </div>

        <div className="c-report-surface-621be989" >
          <button
            type="button"
            onClick={onClose}
            className="c-report-surface-06ddb5e0"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};

const createInitialFormState = () => ({
  name: '',
  age: '',
  gender: 'M',
  type: 'missing_child' as MissingPersonType,
  description: '',
  photo: ''
});

export default function ReportModal({ isOpen, onClose, isPage = false }: Props) {
  const addMissingPerson = useEmergencyStore((state) => state.addMissingPerson);
  const enqueueNewPersonAlert = useEmergencyStore((state) => state.enqueueNewPersonAlert);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRecaptchaReady, setIsRecaptchaReady] = useState(false);

  const [formData, setFormData] = useState(createInitialFormState);
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [showLocationModal, setShowLocationModal] = useState(false);

  // reCAPTCHA 초기화 (execute는 호출하지 않음)
  useEffect(() => {
    const initRecaptcha = async () => {
      try {
        await loadRecaptchaScript();
        setIsRecaptchaReady(true);
        console.log('✅ reCAPTCHA Enterprise 준비 완료 (백엔드에서 자동 검증)');
      } catch (error) {
        console.warn('⚠️ reCAPTCHA 초기화 실패:', error);
        setIsRecaptchaReady(true); // 실패해도 제보는 가능하도록
      }
    };

    if (isOpen) {
      initRecaptcha();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setFormData(createInitialFormState());
      setAddress('');
      setLatitude(null);
      setLongitude(null);
      setShowLocationModal(false);
    }
  }, [isOpen]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleOpenLocationModal = () => {
    setShowLocationModal(true);
  };

  const handleCloseLocationModal = () => {
    setShowLocationModal(false);
  };

  const handleLocationSelect = (selection: LocationSelection) => {
    setAddress(selection.address);
    setLatitude(selection.lat);
    setLongitude(selection.lng);
    setShowLocationModal(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // 중복 제출 방지
    if (isSubmitting) {
      return;
    }

    // 필수 필드 검증
    if (!formData.name || !formData.age) {
      toast.error('이름과 나이를 입력해주세요');
      return;
    }

    if (!address.trim()) {
      toast.error('실종 장소를 검색하여 선택해주세요');
      return;
    }

    if (latitude === null || longitude === null) {
      toast.error('검색 결과에서 정확한 장소를 선택해주세요');
      return;
    }

    // 로그인 확인
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      toast.error('로그인이 필요합니다');
      return;
    }

    setIsSubmitting(true);

    try {
      // reCAPTCHA 토큰 생성
      let recaptchaToken = '';
      try {
        recaptchaToken = await executeRecaptcha('report_submit');
      } catch (error) {
        console.warn('⚠️ reCAPTCHA 토큰 생성 실패:', error);
        toast.error('보안 인증에 실패했습니다. 다시 시도해주세요.');
        setIsSubmitting(false);
        return;
      }

      // 실종자 데이터 생성
      const personData = {
        name: formData.name,
        age: parseInt(formData.age, 10),
        gender: formData.gender,
        location: {
          lat: latitude,
          lng: longitude,
          address: address.trim()
        },
        photo: formData.photo || undefined,
        photos: formData.photo ? [formData.photo] : [],
        description: formData.description || '특이사항 없음',
        type: formData.type
      };

      // API 호출
      const token = await user.getIdToken();
      const apiUrl = `${process.env.REACT_APP_API_URL || ''}/api/reports`;
      console.log('📡 제보 등록:', apiUrl);

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'x-recaptcha-token': recaptchaToken
        },
        body: JSON.stringify({
          person: personData,
          uid: user.uid
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '제보 등록에 실패했습니다');
      }

      // 로컬 스토어에도 추가 및 실시간 알림 큐에 등록
      addMissingPerson(data.report);
      enqueueNewPersonAlert([data.report]);

      // 성공 알림
      toast.success('실종자 제보가 성공적으로 등록되었습니다');

      // 폼 리셋
      setFormData(createInitialFormState());
      setAddress('');
      setLatitude(null);
      setLongitude(null);

      // 모달 닫기
      onClose();
    } catch (error: any) {
      console.error('제보 등록 실패:', error);
      toast.error(error.message || '제보 등록 중 오류가 발생했습니다');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div
        style={{
          position: isPage ? 'static' : 'fixed',
          top: isPage ? undefined : 0,
          left: isPage ? undefined : 0,
          right: isPage ? undefined : 0,
          bottom: isPage ? undefined : 0,
          backgroundColor: isPage ? 'transparent' : 'rgba(0, 0, 0, 0.7)',
          display: isPage ? 'block' : 'flex',
          alignItems: isPage ? undefined : 'center',
          justifyContent: isPage ? undefined : 'center',
          zIndex: isPage ? undefined : 2000,
          padding: isPage ? 0 : '20px'
        }}
        onClick={isPage ? undefined : onClose}
      >
        <div
          className="c-report-surface-21f9ae57" style={{ padding: isPage ? '24px' : '30px', maxWidth: isPage ? 'none' : '600px', maxHeight: isPage ? undefined : '90vh', overflowY: isPage ? undefined : 'auto',  border: isPage ? '1px solid #e2e8f0' : undefined}}
          onClick={(e) => e.stopPropagation()}
        >
        <div className="c-report-surface-8f530d8b" >
          <h2 className="c-report-surface-45d46fd0" >실종자 제보</h2>
          <button
            onClick={onClose}
            className="c-report-surface-2e6974c0"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {/* 실종자 기본 정보 */}
          <div className="c-report-surface-62149a6c" >
            <h3 className="c-report-surface-25db98ad" >실종자 정보</h3>

            <div className="c-report-surface-47e3b7d2" >
              <label className="c-report-surface-4ebd6ae8" >
                이름 <span className="c-report-surface-28191cb9" >*</span>
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                required
                className="c-report-surface-265b3cd3"
              />
            </div>

            <div className="c-report-surface-7047bc0e" >
              <div>
                <label className="c-report-surface-4ebd6ae8" >
                  나이 <span className="c-report-surface-28191cb9" >*</span>
                </label>
                <input
                  type="number"
                  name="age"
                  value={formData.age}
                  onChange={handleChange}
                  required
                  min="0"
                  max="120"
                  className="c-report-surface-265b3cd3"
                />
              </div>

              <div>
                <label className="c-report-surface-4ebd6ae8" >
                  성별
                </label>
                <select
                  name="gender"
                  value={formData.gender}
                  onChange={handleChange}
                  className="c-report-surface-265b3cd3"
                >
                  <option value="M">남성</option>
                  <option value="F">여성</option>
                </select>
              </div>
            </div>

            <div className="c-report-surface-47e3b7d2" >
              <label className="c-report-surface-4ebd6ae8" >
                유형
              </label>
              <select
                name="type"
                value={formData.type}
                onChange={handleChange}
                className="c-report-surface-265b3cd3"
              >
                <option value="missing_child">실종 아동</option>
                <option value="runaway">가출인</option>
                <option value="disabled">지적장애인</option>
                <option value="dementia">치매환자</option>
                <option value="facility">시설보호자</option>
                <option value="unknown">신원불상</option>
              </select>
            </div>
          </div>

          {/* 실종 위치 */}
          <div className="c-report-surface-62149a6c" >
            <h3 className="c-report-surface-25db98ad" >실종 위치</h3>

            <div className="c-report-surface-47e3b7d2" >
              <label className="c-report-surface-4ebd6ae8" >
                실종 위치 검색 <span className="c-report-surface-28191cb9" >*</span>
              </label>
              <button
                type="button"
                onClick={handleOpenLocationModal}
                className="c-report-surface-a9e8ecbe"
              >
                {address ? (
                  <span className="c-report-surface-9e9a6d64" >{address}</span>
                ) : (
                  <span className="c-report-surface-5f0b0fa3" >주소를 검색하여 선택해주세요</span>
                )}
              </button>
              <p className="c-report-surface-5bdb80dd" >
                버튼을 클릭해 주소를 검색하면 자동완성 목록이 표시됩니다. 선택한 위치의 좌표가 자동으로 저장됩니다.
              </p>
              {latitude !== null && longitude !== null && (
                <div
                  className="c-report-surface-f15ab2ab"
                >
                  선택된 좌표: {latitude.toFixed(6)}, {longitude.toFixed(6)}
                </div>
              )}
            </div>
          </div>

          {/* 신체 특징 */}
          <div className="c-report-surface-62149a6c" >
            <label className="c-report-surface-4ebd6ae8" >
              신체 특징 / 착용 의상
            </label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleChange}
              rows={3}
              placeholder="예: 키 150cm, 검은색 패딩, 청바지 착용"
              className="c-report-surface-ed2e14ba"
            />
          </div>

          {/* 사진 URL */}
          <div className="c-report-surface-62149a6c" >
            <label className="c-report-surface-4ebd6ae8" >
              사진 URL (선택사항)
            </label>
            <input
              type="url"
              name="photo"
              value={formData.photo}
              onChange={handleChange}
              placeholder="https://example.com/photo.jpg"
              className="c-report-surface-265b3cd3"
            />
          </div>

          {/* 보안 안내 */}
          <div className="c-report-surface-e50edba3" >
            <div className="c-report-surface-e20c1451" >
              <span className="c-report-surface-ebd2c730" >🔒</span>
              <span className="c-report-surface-3e4d161c" >보안 안내</span>
            </div>
            <ul className="c-report-surface-d96557cf" >
              <li>전화번호 SMS 인증이 완료되어야 제보가 가능합니다</li>
              <li>reCAPTCHA로 자동입력이 방지됩니다</li>
              <li>제보 정보는 안전하게 암호화되어 저장됩니다</li>
              <li>허위 제보 시 법적 책임을 질 수 있습니다</li>
            </ul>
            {isRecaptchaReady && (
              <div className="c-report-surface-338529ec" >
                이 사이트는 reCAPTCHA로 보호되며 Google{' '}
                <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="c-report-surface-1e274ed0" >
                  개인정보 보호정책
                </a>
                {' '}및{' '}
                <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer" className="c-report-surface-1e274ed0" >
                  서비스 약관
                </a>
                이 적용됩니다.
              </div>
            )}
          </div>

          {/* 제출 버튼 */}
          <div className="c-report-surface-d1956ddc" >
            <button
              type="button"
              onClick={onClose}
              className="c-report-surface-02b36812"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="c-report-surface-70755373" style={{backgroundColor: isSubmitting ? '#95a5a6' : '#e74c3c', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.6 : 1}}
            >
              {isSubmitting ? '제보 중...' : '제보하기'}
            </button>
          </div>
        </form>
        </div>
      </div>

      {showLocationModal && (
        <LocationSearchModal
          isOpen={showLocationModal}
          onClose={handleCloseLocationModal}
          onSelect={handleLocationSelect}
          initialQuery={address}
        />
      )}
    </>
  );
}
