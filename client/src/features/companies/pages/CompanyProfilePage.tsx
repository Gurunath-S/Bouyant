import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { companyService } from '../../../services/companies/companyService';
import { useAuthStore } from '../../../stores/authStore';
import { Button } from '../../../components/ui/Button';
import { StallSpaceTypeSelector } from '../../../components/ui/StallSpaceTypeSelector';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { SearchableCombobox } from '../../../components/ui/SearchableCombobox';
import { ALL_COUNTRIES, getStatesForCountry, getCitiesForLocation, normalizeCountryName } from '../../../data/indianStatesCities';
import { Building2, CheckCircle2, Save, FileText } from 'lucide-react';

export const CompanyProfilePage: React.FC = () => {
  const { user, setUser } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm();

  const watchedState = watch('state');
  const watchedCity = watch('city');
  const watchedCountry = watch('country');

  const availableStates = React.useMemo(() => {
    return getStatesForCountry(watchedCountry);
  }, [watchedCountry]);

  const availableCities = React.useMemo(() => {
    return getCitiesForLocation(watchedCountry, watchedState);
  }, [watchedCountry, watchedState]);

  // Reset state + city when country changes
  const handleCountryChange = (val: string) => {
    const normalized = normalizeCountryName(val);
    setValue('country', normalized, { shouldValidate: true });
    setValue('state', '', { shouldValidate: false });
    setValue('city', '', { shouldValidate: false });
  };

  // Reset city when state changes
  const handleStateChange = (val: string) => {
    setValue('state', val, { shouldValidate: true });
    setValue('city', '', { shouldValidate: false });
  };

  const populateForm = React.useCallback(
    (comp: any) => {
      if (!comp) return;
      Object.keys(comp).forEach((key) => {
        if (key === 'country') {
          setValue('country', normalizeCountryName(comp[key] || 'India'));
        } else {
          setValue(key, comp[key]);
        }
      });
      if (!comp.category && comp.industry) {
        setValue('category', comp.industry);
      }
      if (!comp.designation) {
        setValue('designation', 'Exhibitor Representative');
      }
    },
    [setValue]
  );

  useEffect(() => {
    if (user?.company) {
      populateForm(user.company);
    }

    // Refresh company details from server if available
    const targetId = user?.companyId || user?.company?.id;
    if (targetId || user?.role === 'CLIENT') {
      companyService
        .getMyCompany()
        .then((fresh) => {
          if (fresh && fresh.id) {
            populateForm(fresh);
            const currentUser = useAuthStore.getState().user;
            if (currentUser && currentUser.companyId !== fresh.id) {
              setUser({
                ...currentUser,
                companyId: fresh.id,
                company: fresh,
              });
            }
          }
        })
        .catch(() => {});
    }
  }, [user?.companyId, user?.company, user?.role, populateForm, setUser]);

  const onSubmit = async (data: any) => {
    try {
      setLoading(true);
      setSuccessMsg('');
      setErrorMsg('');

      const targetCompanyId = user?.companyId || user?.company?.id;

      const payload: any = {
        name: data.name?.trim(),
        contactPerson: data.contactPerson?.trim(),
        mobile: data.mobile?.trim(),
        email: data.email?.trim(),
        address: data.address?.trim(),
        city: data.city?.trim(),
        state: data.state?.trim(),
        pinCode: data.pinCode?.trim(),
        country: data.country?.trim() || 'India',
        industry: data.industry?.trim() || data.category?.trim() || 'General Exhibitor',
        category: data.category?.trim() || data.industry?.trim() || 'General Exhibitor',
        designation: data.designation?.trim() || 'Exhibitor Representative',
        website: data.website?.trim() || '',
        gstNumber: data.gstNumber?.trim().toUpperCase() || '',
        panNumber: data.panNumber?.trim().toUpperCase() || '',
        tanNumber: data.tanNumber?.trim().toUpperCase() || '',
        stallSpaceType: data.stallSpaceType || null,
      };

      let updatedCompany: any;
      if (targetCompanyId) {
        updatedCompany = await companyService.updateCompany(targetCompanyId, payload);
      } else {
        updatedCompany = await companyService.createCompany(payload);
      }

      if (user && updatedCompany) {
        setUser({
          ...user,
          name: updatedCompany.contactPerson || payload.contactPerson || user.name,
          phone: updatedCompany.mobile || payload.mobile || user.phone,
          companyId: updatedCompany.id || targetCompanyId,
          company: {
            ...(user.company || {}),
            ...updatedCompany,
          },
        });
      }

      setSuccessMsg('Corporate profile updated successfully!');
    } catch (err: any) {
      const msg =
        err.message ||
        err.response?.data?.message ||
        err.originalError?.response?.data?.message ||
        'Failed to update company profile.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Building2 className="w-6 h-6 text-blue-600 dark:text-blue-400" />
          My Company Profile
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Manage your official corporate entity details, GST/PAN tax identifiers, and contact information for exhibition bookings and invoices.
        </p>
      </div>

      {successMsg && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {successMsg}
        </div>
      )}

      {errorMsg && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold rounded-lg">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xs space-y-6">
        {/* Registration & System Badges */}
        {user?.company && (
          <div className="p-4 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-500 dark:text-slate-400">Official Registration Number:</span>
              <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2.5 py-1 rounded text-xs">
                {user.company.regNo || 'Not Assigned'}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-500 dark:text-slate-400">Internal Company Code:</span>
              <span className="font-mono font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 px-2.5 py-1 rounded text-xs">
                {user.company.companyCode}
              </span>
            </div>
            {user?.role === 'ADMIN' && (user.spcode || user.company.spcode) && (
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-500 dark:text-slate-400">Staff SP Code:</span>
                <span className="font-mono font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2.5 py-1 rounded text-xs">
                  {user.spcode || user.company.spcode}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Section 1: Business Identity */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-2 uppercase tracking-wider text-blue-600 dark:text-blue-400">
            1. Corporate Identity
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Official Company Name"
              required
              placeholder="TechCorp Global Solutions Pvt Ltd"
              {...register('name', { required: 'Company name is required' })}
              error={errors.name?.message as string}
            />
            <Input
              label="Industry / Business Domain"
              required
              placeholder="Information Technology & SaaS"
              {...register('industry', { required: 'Industry is required' })}
              error={errors.industry?.message as string}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Exhibitor Category"
              required
              placeholder="Enterprise Hardware / Software"
              {...register('category', { required: 'Category is required' })}
              error={errors.category?.message as string}
            />
            <Input
              label="Corporate Website URL"
              placeholder="https://www.techcorpglobal.com"
              {...register('website')}
            />
          </div>
        </div>

        {/* Section 2: Contact Details */}
        <div className="space-y-4 pt-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-2 uppercase tracking-wider text-blue-600 dark:text-blue-400">
            2. Contact Person &amp; Address
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Contact Person Name"
              required
              placeholder="Alex Rivera"
              {...register('contactPerson', { required: 'Contact person is required' })}
              error={errors.contactPerson?.message as string}
            />
            <Input
              label="Designation"
              required
              placeholder="Head of Marketing"
              {...register('designation', { required: 'Designation is required' })}
              error={errors.designation?.message as string}
            />
            <Input
              label="Mobile Number (10 digits)"
              required
              placeholder="9876543210"
              maxLength={10}
              type="tel"
              error={errors.mobile?.message as string}
              {...register('mobile', {
                required: 'Mobile number is required',
                onChange: (e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                  e.target.value = digits;
                  setValue('mobile', digits, { shouldValidate: true });
                },
              })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Input
              label="Corporate Email"
              required
              type="email"
              placeholder="alex@techcorpglobal.com"
              {...register('email', {
                required: 'Email is required',
                pattern: {
                  value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                  message: 'Please enter a valid email address',
                },
              })}
              error={errors.email?.message as string}
            />
            <SearchableCombobox
              label="Country"
              required
              value={watchedCountry ?? ''}
              onChange={handleCountryChange}
              options={ALL_COUNTRIES}
              placeholder="Select or type Country..."
              error={errors.country?.message as string}
            />
            <SearchableCombobox
              label="State / Province"
              required
              value={watchedState ?? ''}
              onChange={handleStateChange}
              options={availableStates}
              placeholder="Select or type State..."
              error={errors.state?.message as string}
            />
            <SearchableCombobox
              label="City"
              required
              value={watchedCity ?? ''}
              onChange={(val) => {
                setValue('city', val, { shouldValidate: true });
              }}
              options={availableCities}
              placeholder="Select or type City..."
              error={errors.city?.message as string}
            />
            <Input
              label="PIN Code (6 digits)"
              placeholder="400051"
              maxLength={6}
              type="tel"
              {...register('pinCode', {
                onChange: (e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                  e.target.value = digits;
                  setValue('pinCode', digits);
                },
              })}
              error={errors.pinCode?.message as string}
            />
          </div>

          <Textarea
            label="Full Registered Office Address"
            rows={3}
            placeholder="Enter complete building name, street address, and area..."
            {...register('address', { required: 'Address is required' })}
            error={errors.address?.message as string}
          />
        </div>

        {/* Section 3: Tax Identifiers */}
        <div className="space-y-4 pt-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-2 uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-2">
            <FileText className="w-4 h-4" /> 3. Tax Identifiers (for GST &amp; Invoicing)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="GST Registration Number"
              placeholder="27AAACT29381Z6"
              maxLength={15}
              className="font-mono uppercase tracking-wider"
              {...register('gstNumber', {
                onChange: (e) => {
                  const upper = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
                  e.target.value = upper;
                  setValue('gstNumber', upper);
                },
              })}
            />
            <Input
              label="PAN Number"
              placeholder="AAACT29381"
              maxLength={10}
              className="font-mono uppercase tracking-wider"
              {...register('panNumber', {
                onChange: (e) => {
                  const upper = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
                  e.target.value = upper;
                  setValue('panNumber', upper);
                },
              })}
            />
            <Input
              label="Tax Deduction Account (TAN)"
              placeholder="DELT12345E"
              maxLength={10}
              className="font-mono uppercase tracking-wider"
              {...register('tanNumber', {
                onChange: (e) => {
                  const upper = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
                  e.target.value = upper;
                  setValue('tanNumber', upper);
                },
              })}
            />
          </div>
        </div>

        {/* Section 4: Default Stall Space Preference (Optional) */}
        <div className="pt-2">
          <StallSpaceTypeSelector
            value={watch('stallSpaceType') || ''}
            onChange={(val) => setValue('stallSpaceType', val, { shouldDirty: true })}
          />
        </div>

        <div className="pt-4 flex justify-end">
          <Button type="submit" variant="primary" isLoading={loading} leftIcon={<Save className="w-4 h-4" />}>
            Save Corporate Profile
          </Button>
        </div>
      </form>
    </div>
  );
};
