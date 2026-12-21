import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Navbar from "../components/layout/Navbar";
import SanctionEntryForm from "../components/sanctions/SanctionEntryForm";
import { sessionAxios as axios } from "../api/sessionClient.js";

const SanctionEntryPage = () => {
  const { referenceNumber } = useParams();
  const navigate = useNavigate();

  const isEdit = Boolean(referenceNumber);
  const [entry, setEntry] = useState(null);
  const [loading, setLoading] = useState(isEdit);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!referenceNumber) {
      setEntry(null);
      setLoading(false);
      setError("");
      return;
    }

    let cancelled = false;
    const loadEntry = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await axios.get(
          "/api/method/moneygram.moneygram.api.sanction_list.get_sanction_entry",
          {
            params: {
              reference_number: decodeURIComponent(referenceNumber),
            },
          }
        );
        const msg = res?.data?.message;
        if (!cancelled) {
          if (msg?.status === "success" && msg.entry) {
            setEntry(msg.entry);
          } else {
            setError(msg?.message || "Sanction list entry not found.");
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err?.response?.data?.message ||
              err?.message ||
              "Failed to load sanction list entry."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadEntry();
    return () => {
      cancelled = true;
    };
  }, [referenceNumber]);

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#14171F]">
      <Navbar />

      <main className="mx-auto w-[80%] py-8">
        {loading ? (
          <div className="space-y-4">
            <div className="h-5 w-48 animate-pulse rounded bg-slate-200" />
            <div className="h-9 w-72 animate-pulse rounded bg-slate-200" />
            <div className="h-96 animate-pulse rounded-[16px] border border-[#E3E6EB] bg-white" />
          </div>
        ) : error ? (
          <div className="space-y-4">
            <div className="text-[14px]">
              <button
                type="button"
                onClick={() => navigate("/sanction-list")}
                className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-[#9E0C24] hover:underline"
              >
                Sanction list
              </button>{" "}
              <span className="text-[#5B6270]">/ {referenceNumber}</span>
            </div>
            <div className="rounded-[16px] border border-[#F3C6CE] bg-[#FDF1F3] p-6 text-[15px] font-medium text-[#9E0C24]">
              {error}
            </div>
          </div>
        ) : (
          <SanctionEntryForm
            key={entry ? entry.reference_number : "create"}
            initialEntry={entry}
            onCancel={() => navigate("/sanction-list")}
            onSuccess={() => navigate("/sanction-list")}
            onViewEntry={(item) =>
              navigate(
                `/sanction-list/${encodeURIComponent(item.reference_number)}`
              )
            }
          />
        )}
      </main>
    </div>
  );
};

export default SanctionEntryPage;
