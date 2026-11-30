import { sessionFetch as fetch } from "../api/sessionClient.js";
import React, { useState, useCallback, useEffect } from 'react';
import { Stepper } from '../components/Stepper';
import { Summary } from '../components/Summary';
import { SenderCard } from '../components/SenderCard';
import { ReceiverForm } from '../features/exchange/components/ReceiverForm';
import { ReviewStep } from '../components/ReviewStep';
import Navbar from '../components/layout/Navbar';
import { TransferSuccess } from '../components/TransferSuccess';
import { useERPFileUpload } from '../hooks/useERPFileUpload';
import { ExchangeProvider } from '../context/ExchangeContext';
import { useSettings } from '../context/SettingsContext';
import { useERPNextRates } from '../hooks/useERPNextRates';
import { CheckCircle2 } from 'lucide-react';
import { useUser } from '../context/UserContext';
import { useDispatch } from 'react-redux';
import { setIsDealer } from '../store/exchangeSlice';
import { CustomerPhotoCard } from '../features/exchange/components/CustomerPhotoCard';
import { updateCustomerRiskLevel } from '../features/exchange/api/customer';
import { useLocation } from 'react-router-dom';

const Step = {
  ESTIMATE: 1,
  DETAILS: 2,
  REVIEW: 3,
  PAYMENT: 4,
};

const TRANSFER_FEE = 4.99;



const MoneyExchange = () => {
  const location = useLocation();
  const requestedExchangeType = new URLSearchParams(location.search).get('type')?.toUpperCase();
  const startNewExchange = new URLSearchParams(location.search).get('new') === '1';
  const launchExchangeType = ['BUY', 'SELL'].includes(requestedExchangeType) ? requestedExchangeType : null;
  const dispatch = useDispatch();

  useEffect(() => {
    dispatch(setIsDealer(false));
  }, [dispatch]);

  const { uploadFile } = useERPFileUpload();
  const ratesData = useERPNextRates();

  const [summaryChange, setHandleSumamryChange] = useState();
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [customerMode, setCustomerMode] = useState('new'); // 'new' or 'existing'

  // Holds raw Files between DETAILS → REVIEW steps.
  const ticketFileRef = React.useRef(null);
  const customerImageFileRef = React.useRef(null);

  const [customerImageFile, setCustomerImageFile] = useState(null);
  const [customerImageUrl, setCustomerImageUrl] = useState(() => {
    return sessionStorage.getItem('exchangeCustomerImageUrl') || '';
  });
  const [customerFound, setCustomerFound] = useState(false);

  useEffect(() => {
    if (customerImageUrl) {
      sessionStorage.setItem('exchangeCustomerImageUrl', customerImageUrl);
    } else {
      sessionStorage.removeItem('exchangeCustomerImageUrl');
    }
  }, [customerImageUrl]);

  const handleCustomerChange = useCallback((custState) => {
    if (custState.customerFound !== undefined) setCustomerFound(custState.customerFound);
    // If teller has explicitly uploaded / captured a customer photo file, do not overwrite it
    if (customerImageFileRef.current instanceof File) {
      return;
    }
    if (custState.imageUrl !== undefined) {
      const docUrl = custState.customer?.custom_government_document;
      const isDoc = docUrl && custState.imageUrl === docUrl;
      const nextUrl = isDoc ? '' : (custState.imageUrl || '');
      setCustomerImageUrl(nextUrl);
      setCustomerImageFile(null);
      customerImageFileRef.current = null;
    }
  }, []);

  const [currentStep, setCurrentStep] = useState(() => {
    const saved = sessionStorage.getItem('exchangeCurrentStep');
    return !startNewExchange && saved ? JSON.parse(saved) : Step.DETAILS;
  });

  const [formKey, setFormKey] = useState(0);

  const loginUser = useUser();

  const [senderInfo] = useState({
    name: '',
    email: '',
    phone: '',
  });

  const { selectedWarehouse } = useSettings();

  const [receiverInfo, setReceiverInfo] = useState(() => {
    const saved = sessionStorage.getItem('exchangeReceiverInfo');
    const initial = !startNewExchange && saved ? JSON.parse(saved) : {
      firstName: '',
      lastName: '',
      phone_number: '',
      email: '',
      country: '',
      city: '',
      deliveryMethod: 'BANK_DEPOSIT',
      bankName: '',
      accountNumber: '',
      senderCurrency: 'USD',
      receiverCurrency: 'EUR',
    };
    return launchExchangeType ? { ...initial, exchangeType: launchExchangeType } : initial;
  });

  const [summary, setSummary] = useState(() => {
    const saved = sessionStorage.getItem('exchangeSummary');
    const initial = !startNewExchange && saved ? JSON.parse(saved) : {
      sendAmount: null,
      currency: 'USD',
      fee: TRANSFER_FEE,
      exchangeRate: 0.02,
      receiverGets: 920.00,
      receiverCurrency: 'EUR',
      exchangeType: 'BUY',
    };
    return launchExchangeType ? { ...initial, exchangeType: launchExchangeType } : initial;
  });

  // Full transfer payload saved when ReceiverForm submits — used by ReviewStep
  const [transferPayload, setTransferPayload] = useState(() => {
    const saved = sessionStorage.getItem('exchangeTransferPayload');
    return !startNewExchange && saved ? JSON.parse(saved) : null;
  });

  useEffect(() => {
    sessionStorage.setItem('exchangeCurrentStep', JSON.stringify(currentStep));
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [currentStep]);
  useEffect(() => { sessionStorage.setItem('exchangeReceiverInfo', JSON.stringify(receiverInfo)); }, [receiverInfo]);
  useEffect(() => { sessionStorage.setItem('exchangeSummary', JSON.stringify(summary)); }, [summary]);
  useEffect(() => { sessionStorage.setItem('exchangeTransferPayload', JSON.stringify(transferPayload)); }, [transferPayload]);

  const [transactionId, setTransactionId] = useState(() => {
    const saved = sessionStorage.getItem('exchangeTransactionId');
    return saved ? JSON.parse(saved) : null;
  });

  // Stores the created Currency Exchange For Customer doc from ERPNext API
  const [apiResponseDoc, setApiResponseDoc] = useState(() => {
    const saved = sessionStorage.getItem('exchangeApiResponseDoc');
    return saved ? JSON.parse(saved) : null;
  });

  useEffect(() => {
    if (transactionId) sessionStorage.setItem('exchangeTransactionId', JSON.stringify(transactionId));
  }, [transactionId]);

  useEffect(() => {
    if (apiResponseDoc) sessionStorage.setItem('exchangeApiResponseDoc', JSON.stringify(apiResponseDoc));
  }, [apiResponseDoc]);

  const handleSummaryChange = useCallback((incoming) => {

    console.log("handle summary change called.........", incoming)
    setSummary(prev => ({
      ...prev,
      sendAmount: incoming.sendAmount,
      currency: incoming.currency,
      exchangeRate: incoming.exchangeRate,
      receiverGets: incoming.receiverGets,
      fee: incoming.receiverGets * 0.02,
      receiverCurrency: incoming.receiverCurrency,
      exchangeType: incoming.exchangeType,

    }));

    setHandleSumamryChange(incoming)
  }, []);

  // Called when ReceiverForm hits Continue — save full payload and go to REVIEW
  const handleContinue = useCallback((data) => {
    // Keep the raw File object in a ref — sessionStorage can't hold Files.
    // GovernmentIdSection stores a File directly via setValue (not a FileList).
    if (data.ticket instanceof File) {
      ticketFileRef.current = data.ticket;
    } else {
      ticketFileRef.current = null;
    }

    const payloadWithPhoto = {
      ...data,
      customerImageFile: customerImageFileRef.current,
      customerImageUrl,
    };

    setReceiverInfo(data);
    setTransferPayload(payloadWithPhoto);
    console.log('Transfer payload:', payloadWithPhoto);

    setSummary(prev => ({
      ...prev,
      sendAmount: data.sendAmount,
      currency: data.exchangeType === 'BUY' ? data.foreignCurrency : data.localCurrency,
      exchangeRate: data.exchangeRate,
      receiverGets: data.receiverGets,
      receiverCurrency: data.exchangeType === 'BUY' ? data.localCurrency : data.foreignCurrency,
    }));

    // Go to REVIEW (step 4) instead of PAYMENT
    setCurrentStep(Step.REVIEW);
  }, [customerImageUrl]);

  const handleBack = useCallback(() => {
    setCurrentStep(prev => Math.max(Step.ESTIMATE, prev - 1));
  }, []);

  // Called from ReviewStep → Cancel → reset everything and go back to DETAILS
  const handleCancel = useCallback(() => {
    ticketFileRef.current = null;
    customerImageFileRef.current = null;
    setCustomerImageFile(null);
    setCustomerImageUrl('');
    setCustomerMode('new');
    setCustomerFound(false);
    sessionStorage.removeItem('exchangeCustomerImageUrl');
    setReceiverInfo({
      firstName: '',
      lastName: '',
      phone_number: '',
      country: '',
      city: '',
      deliveryMethod: 'BANK_DEPOSIT',
      bankName: '',
      accountNumber: '',
      localCurrency: 'FJD',
      foreignCurrency: 'USD',
    });
    setSummary({
      sendAmount: 0,
      currency: 'USD',
      fee: TRANSFER_FEE,
      exchangeRate: 0.02,
      receiverGets: 920.00,
      receiverCurrency: 'EUR',
      exchangeType: 'BUY',
    });
    setTransferPayload(null);
    setTransactionId(null);
    setApiResponseDoc(null);
    setCurrentStep(Step.DETAILS);

    sessionStorage.removeItem('exchangeCurrentStep');
    sessionStorage.removeItem('exchangeReceiverInfo');
    sessionStorage.removeItem('exchangeSummary');
    sessionStorage.removeItem('exchangeTransferPayload');
    sessionStorage.removeItem('exchangeTransactionId');
    sessionStorage.removeItem('exchangeApiResponseDoc');
    sessionStorage.removeItem('exchangeInvoiceData');
    setFormKey(prev => prev + 1);
  }, []);

  // Called from ReviewStep → Edit buttons → go back to DETAILS
  const handleEditFromReview = useCallback(() => {
    setCurrentStep(Step.DETAILS);
  }, []);

  // Called from ReviewStep → Confirm & Send → go to PAYMENT
  // const handleConfirm = useCallback(() => {
  //   const txId = `#TRX-${Math.floor(100000 + Math.random() * 900000)}`;
  //   setTransactionId(txId);
  //   setCurrentStep(Step.PAYMENT);
  //   // TODO: trigger your actual payment / API call here
  //   console.log('Confirmed! Proceeding to payment with:', transferPayload);
  // }, [transferPayload]);




  const handleConfirm = useCallback(async () => {
    if (!transferPayload) return;

    if (!selectedWarehouse?.warehouse) {
      setShowLocationModal(true);
      return;
    }

    try {
      const uploadedDocuments = [];
      for (const row of transferPayload.documents || []) {
        const attachment = row.attachment instanceof File
          ? await uploadFile(row.attachment, { isPrivate: 1 })
          : row.attachment;
        if (typeof attachment !== 'string' || !attachment.trim()) throw new Error(`Please go back and reselect the attachment for ${row.document_type}. The selected file was lost after a page refresh.`);
        uploadedDocuments.push({ document_type: row.document_type.trim(), attachment, notes: row.notes || '' });
      }
      const documentUrl = type => uploadedDocuments.find(row => row.document_type === type)?.attachment || null;
      const uploadedFileUrl = documentUrl(transferPayload.government_id || (transferPayload.idType === 'PASSPORT' ? 'Passport' : 'Government ID')) || uploadedDocuments[0]?.attachment || null;
      const ticketDocUrl = documentUrl('Ticket');

      // Collect all government document attachment URLs to ensure customer photo is NEVER a government document
      const docAttachmentUrls = new Set(uploadedDocuments.map(d => d.attachment).filter(Boolean));
      if (uploadedFileUrl) docAttachmentUrls.add(uploadedFileUrl);

      let customerPhotoUrl = null;
      const custPhoto = customerImageFileRef.current || (transferPayload.customerImageFile instanceof File ? transferPayload.customerImageFile : null);
      if (custPhoto instanceof File) {
        customerPhotoUrl = await uploadFile(custPhoto, {
          isPrivate: 0,
        });
      } else if (
        typeof customerImageUrl === "string" &&
        customerImageUrl &&
        !customerImageUrl.startsWith("blob:") &&
        !docAttachmentUrls.has(customerImageUrl)
      ) {
        customerPhotoUrl = customerImageUrl;
      } else if (
        typeof transferPayload.customerImageUrl === "string" &&
        transferPayload.customerImageUrl &&
        !transferPayload.customerImageUrl.startsWith("blob:") &&
        !docAttachmentUrls.has(transferPayload.customerImageUrl)
      ) {
        customerPhotoUrl = transferPayload.customerImageUrl;
      }
      // Decide which field to use
      let idDocumentField = {};

      if (uploadedFileUrl) {
        if (transferPayload.idType === "PASSPORT") {
          idDocumentField.passport_photo__scan = uploadedFileUrl;
        }

        if (transferPayload.idType === "GOVERNMENT_ID") {
          idDocumentField.government_id_photo__scan = uploadedFileUrl;
        }
      }

      let denominationData = [];

      let receiverData = []

      if (transferPayload.exchangeType === "BUY") {

        denominationData =
          transferPayload.receiverDenominationRows?.map(row => {
            const { denomination_value, denomination_type } = row;
            let itemName = denomination_value;

            if (
              denomination_type === "Note" &&
              transferPayload.notes &&
              transferPayload.notes_name
            ) {
              const index = transferPayload.notes.findIndex(
                n => n === denomination_value
              );
              if (index !== -1) itemName = transferPayload.notes_name[index];
            }

            if (
              denomination_type === "Coin" &&
              transferPayload.coins &&
              transferPayload.coins_name
            ) {
              const index = transferPayload.coins.findIndex(
                c => c === denomination_value
              );
              if (index !== -1) itemName = transferPayload.coins_name[index];
            }

            return {
              denomination: itemName,
              qty: row.count,
              amount: row.subtotal
            };
          }) || [];

        receiverData =
          transferPayload.senderDenominationRows?.map(row => {
            const { denomination_value, denomination_type } = row;
            let itemName = denomination_value;

            if (
              denomination_type === "Note" &&
              transferPayload.sender_notes &&
              transferPayload.sender_notes_name
            ) {
              const index = transferPayload.sender_notes.findIndex(
                n => n === denomination_value
              );
              if (index !== -1) itemName = transferPayload.sender_notes_name[index];
            }

            if (
              denomination_type === "Coin" &&
              transferPayload.sender_coins &&
              transferPayload.sender_coins_name
            ) {
              const index = transferPayload.sender_coins.findIndex(
                c => c === denomination_value
              );
              if (index !== -1) itemName = transferPayload.sender_coins_name[index];
            }

            return {
              denomination: itemName,
              qty: row.count,
              amount: row.subtotal
            };
          }) || [];

      } else {

        denominationData =
          transferPayload.senderDenominationRows?.map(row => {
            const { denomination_value, denomination_type } = row;
            let itemName = denomination_value;

            if (
              denomination_type === "Note" &&
              transferPayload.sender_notes &&
              transferPayload.sender_notes_name
            ) {
              const index = transferPayload.sender_notes.findIndex(
                n => n === denomination_value
              );
              if (index !== -1) itemName = transferPayload.sender_notes_name[index];
            }

            if (
              denomination_type === "Coin" &&
              transferPayload.sender_coins &&
              transferPayload.sender_coins_name
            ) {
              const index = transferPayload.sender_coins.findIndex(
                c => c === denomination_value
              );
              if (index !== -1) itemName = transferPayload.sender_coins_name[index];
            }

            return {
              denomination: itemName,
              qty: row.count,
              amount: row.subtotal
            };
          }) || [];

        receiverData =
          transferPayload.receiverDenominationRows?.map(row => {
            const { denomination_value, denomination_type } = row;
            let itemName = denomination_value;

            if (
              denomination_type === "Note" &&
              transferPayload.notes &&
              transferPayload.notes_name
            ) {
              const index = transferPayload.notes.findIndex(
                n => n === denomination_value
              );
              if (index !== -1) itemName = transferPayload.notes_name[index];
            }

            if (
              denomination_type === "Coin" &&
              transferPayload.coins &&
              transferPayload.coins_name
            ) {
              const index = transferPayload.coins.findIndex(
                c => c === denomination_value
              );
              if (index !== -1) itemName = transferPayload.coins_name[index];
            }

            return {
              denomination: itemName,
              qty: row.count,
              amount: row.subtotal
            };
          }) || [];
      }


      const localAmount = transferPayload.exchangeType === 'BUY' ? transferPayload.sendAmount : transferPayload.receiverGets;
      const foreignAmount = transferPayload.exchangeType === 'BUY' ? transferPayload.receiverGets : transferPayload.sendAmount;

      const apiPayload = {
        data: {
          verification_id_type: transferPayload.idType,
          documents: uploadedDocuments,
          passport_number: transferPayload.idNumber,
          first_name: transferPayload.firstName,
          last_name: transferPayload.lastName,
          phone_number: transferPayload.phone_number || transferPayload.phoneNumber || transferPayload.phone || null,
          receiver_mailid: transferPayload.email || senderInfo.email,
          destination_country: transferPayload.country,
          city__province: transferPayload.city,
          id_number: transferPayload.idNumber,
          government_id: transferPayload.government_id,
          customer_id: transferPayload.customer_id,
          customer_name_and_dob: `${transferPayload.idName}_${transferPayload.dateOfBirth}`,
          full_name: transferPayload.idName,
          date_of_birth: transferPayload.dateOfBirth,
          id_issue_date: transferPayload.id_issue_date || null,
          id_expiry_date: transferPayload.id_expiry_date || null,
          occupation: transferPayload.occupation,
          second_last_name_family_name: transferPayload.secondLastName,
          id_issue_stateprovince: transferPayload.idIssueState,
          id_issue_country: transferPayload.idIssueCountry,
          customer_image: customerPhotoUrl,
          image: customerPhotoUrl,
          ticket: transferPayload.ticket,
          oet_code: transferPayload.oet_code,
          ...idDocumentField,


          local_amount: localAmount,
          fjd_equivalent: localAmount,
          local_currency: "FJD",
          local_currency_type: transferPayload.localCurrency,

          foreign_amount: foreignAmount,
          foreign_currency_type: transferPayload.foreignCurrency,

          expected: localAmount,
          counted: localAmount,
          balanced: 0,

          exchange_rate: transferPayload.exchangeRate,
          exchangeType: transferPayload.exchangeType,
          transfer_fee: summary.fee,
          send_amount: transferPayload.sendAmount,
          total_amount: transferPayload.sendAmount + summary.fee,

          customer_request_reference: transferPayload.request_reference || null,
          rbf_purpose: transferPayload.rbf_purpose || null,
          rbf_documents: transferPayload.rbf_documents || [],
          nationality: transferPayload.nationality || null,
          nationality_type: transferPayload.nationality_type || null,
          other_nationality: transferPayload.other_nationality || null,
          residency_status: transferPayload.residency_status || null,
          source_of_funds: transferPayload.source_of_funds || null,
          rbf_approval: transferPayload.rbf_approval || null,
          rbf_beneficiary_reference: transferPayload.rbf_beneficiary_reference || null,
          rbf_student_reference: transferPayload.rbf_student_reference || null,
          rbf_family_reference: transferPayload.rbf_family_reference || null,
          rbf_invoice_reference: transferPayload.rbf_invoice_reference || null,
          imported_funds_available_fjd: transferPayload.imported_funds_available_fjd || null,
          passport_endorsement_completed: transferPayload.passport_endorsement_completed ? 1 : 0,
          tf_form_reference: transferPayload.tf_form_reference || null,
          sanctions_acknowledged_references: transferPayload.sanctions_acknowledged_references || "",
          tin_number: transferPayload.tinNumber || null,
          risk_level: transferPayload.risk_level || 'Low',
          remarks: transferPayload.remarks || '',

          purposeOfTransaction: transferPayload.purposeOfTransaction,
          travelDate: transferPayload.travelDate,
          destination: transferPayload.destination,
          pnrNumber: transferPayload.pnrNumber,
          airwaysName: transferPayload.airwaysName,
          flightNumber: transferPayload.flightNumber,
          ticket: ticketDocUrl || (typeof transferPayload.ticket === "string" ? transferPayload.ticket : null),

          denomination: denominationData,

          receiver__gets: receiverData,

          warehouse: selectedWarehouse?.warehouse

        },
      };


      const response = await fetch(
        "/api/method/moneygram.moneygram.api.create_currency_exchange.create_currency_exchange",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify(apiPayload),
        }
      );

      const result = await response.json().catch(() => null);

      console.log("API Response:", result);

      if (!response.ok || !result || result?.message?.status === "error" || result?.status === "error") {
        let errorMsg = "Something went wrong while creating exchange";
        if (result?.message?.message) {
          errorMsg = result.message.message;
        } else if (result?.message && typeof result.message === "string") {
          errorMsg = result.message;
        } else if (result?.error) {
          errorMsg = result.error;
        } else if (result?._server_messages) {
          try {
            const messages = JSON.parse(result._server_messages);
            errorMsg = messages.map((message) => {
              try { return JSON.parse(message).message || message; }
              catch { return message; }
            }).join("\n");
          } catch { errorMsg = result._server_messages; }
        } else if (result?.exception) {
          errorMsg = result.exception.split("\n").filter(Boolean).pop();
        } else if (result?.exc) {
          errorMsg = "Server processing error. Please verify input data.";
        }
        console.error(errorMsg);
        alert(errorMsg);
        return;
      }

      const createdDoc = result?.message?.data || result?.data || result;
      setApiResponseDoc(createdDoc);

      const targetCustId = createdDoc?.customer_id || transferPayload?.customer_id || transferPayload?.full_name;
      if (targetCustId && transferPayload?.risk_level) {
        updateCustomerRiskLevel(targetCustId, transferPayload.risk_level, loginUser).catch(() => { });
      }

      const txId = createdDoc?.name || `#TRX-${Math.floor(100000 + Math.random() * 900000)}`;
      setTransactionId(txId);

      setCurrentStep(Step.PAYMENT);

    } catch (error) {
      console.error("API Error:", error);
      alert("Something went wrong while creating exchange: " + (error?.message || error));
    }
  }, [transferPayload, senderInfo.email, summary, transferPayload?.receiverDenominationRows, loginUser]);



  const handleDashboard = useCallback(() => {
    ticketFileRef.current = null;
    customerImageFileRef.current = null;
    setCustomerImageFile(null);
    setCustomerImageUrl('');
    setCustomerMode('new');
    setCustomerFound(false);
    sessionStorage.removeItem('exchangeCustomerImageUrl');
    // Reset receiver info
    setReceiverInfo({
      firstName: '',
      lastName: '',
      country: '',
      city: '',
      deliveryMethod: 'BANK_DEPOSIT',
      bankName: '',
      accountNumber: '',
      senderCurrency: 'USD',
      receiverCurrency: 'EUR',
    });

    // Reset summary
    setSummary({
      sendAmount: 0,
      currency: 'USD',
      fee: TRANSFER_FEE,
      exchangeRate: 0.02,
      receiverGets: 920.00,
      receiverCurrency: 'EUR',
      exchangeType: 'BUY',
    });

    // Clear transfer data
    setTransferPayload(null);
    setTransactionId(null);
    setApiResponseDoc(null);

    // Go back to form step
    setCurrentStep(Step.DETAILS);

    sessionStorage.removeItem('exchangeCurrentStep');
    sessionStorage.removeItem('exchangeReceiverInfo');
    sessionStorage.removeItem('exchangeSummary');
    sessionStorage.removeItem('exchangeTransferPayload');
    sessionStorage.removeItem('exchangeTransactionId');
    sessionStorage.removeItem('exchangeApiResponseDoc');
    sessionStorage.removeItem('exchangeInvoiceData');
    setFormKey(prev => prev + 1);

  }, []);

  const handleDownloadReceipt = useCallback(() => {
    // TODO: generate PDF receipt
    console.log('Download receipt for:', transactionId);
  }, [transactionId]);

  // ── Step content ─────────────────────────────────────────────────────────────
  const renderStepContent = () => {
    if (currentStep === Step.REVIEW) {
      return (
        <ReviewStep
          data={transferPayload}
          senderName={senderInfo.name}
          paymentLabel="Visa •••• 4242"
          fee={TRANSFER_FEE}
          onEdit={handleEditFromReview}
          onCancel={handleCancel}
          onConfirm={handleConfirm}
        />
      );
    }

    if (currentStep === Step.PAYMENT) {

      return (
        <TransferSuccess
          data={transferPayload}
          apiDoc={apiResponseDoc}
          transactionId={transactionId}
          estimatedArrival="Today by 5:00 PM"
          onDashboard={handleDashboard}
          onDownloadReceipt={handleDownloadReceipt}
          isExchange={true}
        />
      );
    }


    return (
      <>
        <SenderCard sender={senderInfo} />

        <ReceiverForm
          key={`form-refresh-key-${formKey}`}
          initialData={receiverInfo}
          sendAmount={summary.sendAmount}
          onContinue={handleContinue}
          onClear={handleCancel}
          onSummaryChange={handleSummaryChange}
          ratesData={ratesData}
          onCustomerChange={handleCustomerChange}
        />

        <div className="text-gray-400 text-xs font-semibold max-w-2xl px-2 leading-relaxed">
          By clicking continue, you agree to MoneyFlow's Terms of Service and Privacy Policy.
          Funds are usually delivered within minutes, subject to bank processing times and
          holiday schedules in the destination country.
        </div>
      </>
    );
  };


  return (
    <div className="min-h-screen flex flex-col bg-page text-ink transition-colors">
      <Navbar />

      <ExchangeProvider summary={summary}>
        <main className="grow py-8 sm:py-10 px-4 sm:px-6 lg:px-8 xl:px-12 w-full pb-28 sm:pb-32">
          <div className="max-w-[80%] mx-auto flex flex-col gap-6 sm:gap-8 w-full min-w-0">

            <Stepper currentStep={currentStep} />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start w-full min-w-0">

              {/* Main Column — full width on success page */}
              <div className={`${currentStep === Step.PAYMENT ? 'lg:col-span-12' : 'lg:col-span-8'} flex flex-col gap-6 w-full min-w-0`}>
                {currentStep === Step.DETAILS && (
                  <div className="flex flex-col gap-2">
                    <h1 className="text-gray-900 text-h1 font-bold tracking-tight">
                      How much money are you exchanging{" "}
                      <span className="text-[#E00000] italic">today ?</span>
                    </h1>
                  </div>
                )}

                {renderStepContent()}
              </div>

              {/* Sidebar — hidden on success page */}
              {currentStep !== Step.PAYMENT && (
                <div className="lg:col-span-4 lg:sticky lg:top-8 flex flex-col gap-6 self-start w-full min-w-0">
                  <Summary transferPayload={summaryChange} />

                  {/* CUSTOMER PHOTO CARD */}
                  <CustomerPhotoCard
                    customerImageUrl={customerImageUrl}
                    customerImageFile={customerImageFile}
                    onImageChange={(file, previewUrl) => {
                      setCustomerImageFile(file);
                      customerImageFileRef.current = file;
                      setCustomerImageUrl(previewUrl);
                    }}
                    onImageRemove={() => {
                      setCustomerImageFile(null);
                      customerImageFileRef.current = null;
                      setCustomerImageUrl('');
                    }}
                    disabled={currentStep === Step.REVIEW}
                    customerFound={customerFound}
                  />
                </div>
              )}

            </div>
          </div>
        </main>
      </ExchangeProvider>

      <footer className="py-8 px-10 border-t border-gray-100 text-center text-gray-400 text-xs font-bold uppercase tracking-[0.2em]">
        © 2026 MoneyGram.
      </footer>


      {/* Location required modal */}
      {showLocationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-sm w-full mx-4 flex flex-col items-center gap-5">
            <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center">
              <svg className="w-7 h-7 text-[#E00000]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
            </div>
            <div className="text-center">
              <h2 className="text-gray-900 text-xl font-bold mb-2">No Location Selected</h2>
              <p className="text-gray-500 text-sm leading-relaxed">
                Please select a <span className="font-semibold text-gray-700">Location</span> before confirming the transaction. You can change it from the settings.
              </p>
            </div>
            <button
              onClick={() => setShowLocationModal(false)}
              className="w-full py-3 rounded-xl bg-[#E00000] text-white font-bold text-sm tracking-wide hover:bg-red-700 transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default MoneyExchange;
